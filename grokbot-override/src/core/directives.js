// Live `::card{…}` and `::preview{…}` directives in the open Bot Chat
// (Cards 7, part 3). Pure helpers; the UI is src/ui/Directives.tsx.
//
// Stock draws both through its transcript-directive slot, which takes the
// session and the machine from the ACTIVE chat (agent-cards reads
// host.state.cwd / connectionId / profile; the preview directive reads the
// focused session view), so it cannot be pointed at a bot this screen shows
// without activating it. These helpers let the override draw them from the
// bot's OWN session instead, on the same contracts:
//
//  - grammar: `::name{key="value" …}` where a word can start, brace body on
//    one line (apps/desktop/src/lib/transcript-directives.ts, Hermes Agent,
//    MIT); unquoted `key=value` is accepted too. Only `card` and `preview`
//    are claimed; any other name, and anything inside a code fence or inline
//    code, stays the prose it was.
//  - card files: `card.v1` JSON at a workspace-relative path, validated as
//    the agent-cards skill and plugin define it (kinds task / draft-email /
//    approval, at most 3 actions, `send` up to 500 chars, file up to 32 KB).
//  - preview: a workspace HTML file shown in a sandboxed frame
//    (`sandbox="allow-scripts"`, no same-origin), with a size report and the
//    `window.hermes.send` / `data-hermes-send` voice, as stock's
//    inline-preview-directive.tsx does: token-gated, 500 chars, one per
//    second, every intent acked. Stricter than stock in two ways: the frame
//    gets a Content-Security-Policy with no network at all (PREVIEW_CSP), and
//    an intent never goes out by itself: the parent shows the exact text with
//    its own Send / Dismiss and waits for the user's click (previewIntentRoute
//    is kept for older callers and is no longer used by the frame).
//
// Files are read from the bot's machine by REST relative to its session
// (`/api/fs/read-text?path=<rel>&session_id=<stored id>`, which resolves
// against that session's own working directory), and button clicks and
// widget intents go back to the bot's chat as a hidden user turn
// (`prompt.submit {display_kind: 'hidden'}`, stock submit.ts).

export const DIRECTIVE_NAMES = Object.freeze(['card', 'preview'])
const BODY_MAX = 2048
const DIRECTIVE_RE = new RegExp(String.raw`(^|\s)::(card|preview)\{([^{}\n]{0,${BODY_MAX}})\}`, 'g')
const ATTR_RE = /([a-z][\w-]{0,63})=(?:"([^"]*)"|'([^']*)'|([^\s"'{}]+))/gi
const FENCE_RE = /^\s{0,3}(```+|~~~+)/

/** `key="value"` pairs (single quotes and bare values too); keys lowercased. */
export function parseDirectiveAttrs(body) {
  const attrs = {}
  for (const pair of String(body || '').matchAll(ATTR_RE)) {
    attrs[pair[1].toLowerCase()] = (pair[2] ?? pair[3] ?? pair[4] ?? '').replace(/^<(https?:\/\/[^<>\s]+)>$/i, '$1')
  }
  return attrs
}

/** Split a finished message into prose and claimed directives, in order:
 *  `[{ kind: 'prose', text } | { kind: 'directive', name, attrs, source }]`.
 *  Null when it holds none (render the text as it always was). */
export function splitDirectives(text) {
  const raw = String(text || '')
  if (!raw.includes('::')) return null
  const out = []
  let prose = ''
  let found = false
  let fence = ''
  const push = chunk => {
    prose += chunk
  }
  const flush = () => {
    if (prose.trim()) out.push({ kind: 'prose', text: prose.replace(/^\n+|\s+$/g, '') })
    prose = ''
  }
  const lines = raw.split('\n')
  lines.forEach((line, index) => {
    const nl = index < lines.length - 1 ? '\n' : ''
    const fenceMark = FENCE_RE.exec(line)
    if (fence) {
      if (fenceMark && fenceMark[1][0] === fence[0] && fenceMark[1].length >= fence.length) fence = ''
      push(line + nl)
      return
    }
    if (fenceMark) {
      fence = fenceMark[1]
      push(line + nl)
      return
    }
    let last = 0
    let hit = false
    for (const match of line.matchAll(DIRECTIVE_RE)) {
      const start = match.index + match[1].length
      // Inside inline code (an odd number of backticks before it): prose.
      if ((line.slice(0, start).match(/`/g) || []).length % 2 === 1) continue
      push(line.slice(last, start))
      flush()
      out.push({ kind: 'directive', name: match[2], attrs: parseDirectiveAttrs(match[3]), source: line.slice(start, match.index + match[0].length) })
      last = match.index + match[0].length
      hit = true
      found = true
    }
    push(hit ? line.slice(last).trim() ? line.slice(last) + nl : nl : line + nl)
  })
  flush()
  return found ? out : null
}

/** A workspace-relative path, normalised; null for anything absolute, a URL,
 *  a home path, or one that climbs out with `..` (agent-cards
 *  normalizeWorkspaceRel). */
export function workspaceRelPath(file) {
  if (typeof file !== 'string') return null
  const raw = file.trim()
  if (!raw) return null
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) return null
  if (raw.startsWith('/') || raw.startsWith('\\') || raw.startsWith('~')) return null
  const parts = []
  for (const part of raw.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue
    if (part === '..') return null
    parts.push(part)
  }
  return parts.length ? parts.join('/') : null
}

/** The REST read of a workspace file of the bot's session. */
export function workspaceReadRequest(rel, sessionId, scope) {
  return {
    path: `/api/fs/read-text?path=${encodeURIComponent(rel)}${sessionId ? `&session_id=${encodeURIComponent(sessionId)}` : ''}`,
    timeoutMs: 5000,
    ...(scope?.connectionId ? { connectionId: scope.connectionId } : {}),
    ...(scope?.profile ? { profile: scope.profile } : {})
  }
}

// ── card.v1 ───────────────────────────────────────────────────────────────

export const CARD_KINDS = Object.freeze(['task', 'draft-email', 'approval'])
const CARD_STATES = ['pending', 'running', 'done', 'error', 'awaiting-approval']
export const MAX_SEND_CHARS = 500
export const MAX_CARD_CHARS = 32768
const MAX_ACTIONS = 3
const ACTION_STYLES = ['primary', 'danger']

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const filled = value => typeof value === 'string' && value.trim().length > 0
const text = value => (typeof value === 'string' ? value : '')

function bodyItem(item) {
  if (!isObject(item)) return null
  if (item.type === 'text') return typeof item.text === 'string' ? { type: 'text', text: item.text } : null
  if (item.type === 'kv' && Array.isArray(item.rows)) {
    return { type: 'kv', rows: item.rows.filter(r => Array.isArray(r) && typeof r[0] === 'string' && typeof r[1] === 'string').map(r => [r[0], r[1]]) }
  }
  if (item.type === 'fields' && Array.isArray(item.items)) {
    return { type: 'fields', items: item.items.filter(f => isObject(f) && typeof f.label === 'string' && typeof f.value === 'string').map(f => ({ label: f.label, value: f.value })) }
  }
  return null
}

/** A `card.v1` object as the card draws it, or null when it is not one. */
export function validateCard(value) {
  if (!isObject(value) || value.schema !== 'card.v1' || !CARD_KINDS.includes(value.kind) || !filled(value.title)) return null
  if (!isObject(value.status) || !CARD_STATES.includes(value.status.state)) return null
  if (value.body !== undefined && !Array.isArray(value.body)) return null
  if (value.email !== undefined && !isObject(value.email)) return null
  if (value.actions !== undefined && !Array.isArray(value.actions)) return null
  if (value.resolved !== undefined && value.resolved !== null && (!isObject(value.resolved) || !filled(value.resolved.action))) return null
  const actions = []
  for (const action of value.actions || []) {
    if (actions.length >= MAX_ACTIONS) break
    if (!isObject(action) || !filled(action.label) || typeof action.send !== 'string') continue
    const send = action.send.trim().slice(0, MAX_SEND_CHARS)
    if (send) actions.push({ label: action.label.trim(), style: ACTION_STYLES.includes(action.style) ? action.style : 'default', send })
  }
  return {
    schema: 'card.v1',
    kind: value.kind,
    title: value.title.trim(),
    status: { state: value.status.state, label: filled(value.status.label) ? value.status.label.trim() : null },
    body: (value.body || []).map(bodyItem).filter(Boolean),
    email: value.email ? { to: text(value.email.to), cc: text(value.email.cc), subject: text(value.email.subject), bodyText: text(value.email.bodyText) } : null,
    actions,
    resolved: isObject(value.resolved) ? { action: value.resolved.action.trim(), at: text(value.resolved.at) } : null
  }
}

/** Parse a read-text reply into `{ ok: true, card }` or `{ ok: false, reason }`. */
export function cardFromRead(result) {
  if (!result || result.binary || typeof result.text !== 'string' || !result.text) return { ok: false, reason: 'unreadable' }
  if (result.truncated || result.text.length > MAX_CARD_CHARS) return { ok: false, reason: 'too-large' }
  let parsed
  try {
    parsed = JSON.parse(result.text)
  } catch {
    return { ok: false, reason: 'json' }
  }
  const card = validateCard(parsed)
  return card ? { ok: true, card } : { ok: false, reason: 'schema' }
}

/** Nothing more will change: resolved, done or failed (polling stops). */
export function isFinalCard(card) {
  return Boolean(card && (card.resolved || card.status.state === 'done' || card.status.state === 'error'))
}

export function statusLabel(status) {
  if (status?.label) return status.label
  return { pending: 'Pending', running: 'Running', done: 'Done', error: 'Error', 'awaiting-approval': 'Awaiting approval' }[status?.state] || String(status?.state || '')
}

/** The chip a card shows, or null: only states that say something (running,
 *  done, error). Approval cards and waiting states (pending,
 *  awaiting-approval) show none; the rows are the question. */
export function cardChip(card) {
  const state = card?.status?.state
  if (!card || card.kind === 'approval' || !['running', 'done', 'error'].includes(state)) return null
  return { state, label: statusLabel(card.status) }
}

export const LEAD_MAX_CHARS = 200

/** The card's question line: its body when that is one short text line under
 *  a title (drawn at body size, not as small grey text); null otherwise. */
export function cardLead(card) {
  if (!card || !filled(card.title) || card.body?.length !== 1 || card.body[0].type !== 'text') return null
  const line = card.body[0].text.trim()
  return line && !line.includes('\n') && line.length <= LEAD_MAX_CHARS ? line : null
}

// ── preview frames ────────────────────────────────────────────────────────

export const PREVIEW_MIN_HEIGHT = 120
export const PREVIEW_MAX_HEIGHT = 1200
export const PREVIEW_DEFAULT_HEIGHT = 280
export const INTENT_THROTTLE_MS = 1000
/** How recent the user's own step into a frame must be for its intent to go
 *  out without asking (the parent saw its window blur onto that frame). */
export const PREVIEW_GESTURE_MS = 3000
/** A click on Send within this long after the waiting text changed is ignored. */
export const PREVIEW_SWAP_GRACE_MS = 1000
/** No network from a preview: inline script and style, data:/blob: images,
 *  fonts and media only. Previews must be self-contained pages. */
export const PREVIEW_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:"
const SIZE_TYPE = 'hermes-inline-preview-size'
const INTENT_TYPE = 'hermes-inline-preview-intent'
const ACK_TYPE = 'hermes-inline-preview-intent-ack'

export const isHtmlFile = rel => /\.html?$/i.test(String(rel || ''))

/** The frame's first height: the directive's `height`, clamped, else the default. */
export function previewStartHeight(raw) {
  const n = Number(raw)
  return Number.isInteger(n) ? Math.min(PREVIEW_MAX_HEIGHT, Math.max(PREVIEW_MIN_HEIGHT, n)) : PREVIEW_DEFAULT_HEIGHT
}

/** The prelude: the no-network CSP first, then the theme: friendly tokens
 *  (--foreground, --muted-foreground, --accent, --border, --card), the color
 *  scheme, the app font, no margins and a transparent background; the page's
 *  own styles win (a page can add CSP rules, never loosen these). */
export function previewPrelude(vars, font, colorScheme) {
  const tokens = Object.entries(vars || {})
    .filter(([name, value]) => /^--[a-z-]+$/.test(name) && typeof value === 'string' && value && !/[<>{};]/.test(value))
    .map(([name, value]) => `${name}:${value}`)
    .join(';')
  const safeFont = typeof font === 'string' && font && !/[<>{};]/.test(font) ? `font-family:${font};` : ''
  const scheme = colorScheme === 'dark' ? 'dark' : 'light'
  return `<meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}"><style>:root{color-scheme:${scheme};${tokens}}html,body{margin:0;padding:0;background:transparent;color:var(--foreground,inherit);${safeFont}}</style>`
}

/** The script that reports the document's height to the parent and gives the
 *  page `window.hermes.send(prompt)` plus `data-hermes-send` clicks. */
export function previewScript(token) {
  const t = JSON.stringify(String(token))
  return (
    '<script>(function(){var t=' + t + ';var lastH=0;' +
    'function post(){var d=document.documentElement,b=document.body;var h=Math.max(d?d.scrollHeight:0,b?b.scrollHeight:0);' +
    'if(Math.abs(h-lastH)>1){lastH=h;parent.postMessage({type:' + JSON.stringify(SIZE_TYPE) + ',token:t,height:h},"*")}}' +
    'if(typeof ResizeObserver==="function"){var ro=new ResizeObserver(post);ro.observe(document.documentElement);if(document.body)ro.observe(document.body)}' +
    'addEventListener("load",post);post();' +
    'var n=0,w={};addEventListener("message",function(e){var m=e.data;if(e.source!==parent||!m||m.type!==' + JSON.stringify(ACK_TYPE) + '||m.token!==t||!w[m.id])return;var r=w[m.id];delete w[m.id];r(m.ack)});' +
    'function send(p){if(typeof p!=="string"||!p.trim())return Promise.resolve({ok:false,error:"invalid"});var id=++n;return new Promise(function(res){' +
    'var k=setTimeout(function(){if(w[id]){delete w[id];res({ok:false,error:"undelivered"})}},5000);w[id]=function(a){clearTimeout(k);res(a)};' +
    'parent.postMessage({type:' + JSON.stringify(INTENT_TYPE) + ',token:t,id:id,prompt:p},"*")})}' +
    'window.hermes={send:send,maxLength:' + MAX_SEND_CHARS + '};' +
    'addEventListener("click",function(e){var el=e.target&&e.target.closest?e.target.closest("[data-hermes-send]"):null;if(el)send(el.getAttribute("data-hermes-send")||"")},true)})()</script>'
  )
}

/** The frame's srcdoc: prelude first, the script before `</body>` (or at the end). */
export function previewDocument(html, token, prelude) {
  const doc = String(html || '')
  const script = previewScript(token)
  const close = /<\/body\s*>/i.exec(doc)
  return prelude + (close ? doc.slice(0, close.index) + script + doc.slice(close.index) : doc + script)
}

/** A size report from OUR frame (type and token), clamped; null otherwise. */
export function previewHeightFrom(data, token) {
  if (!isObject(data) || data.type !== SIZE_TYPE || data.token !== token) return null
  const h = data.height
  if (typeof h !== 'number' || !Number.isFinite(h) || h <= 0) return null
  return Math.min(PREVIEW_MAX_HEIGHT, Math.max(PREVIEW_MIN_HEIGHT, Math.ceil(h)))
}

// What a widget or card may send (idea from dantemoon1/hermes-bot, MIT,
// InlinePage.swift `mayBeSent`): only text the line under the widget can show
// as it is. No control character but a tab or line break; nothing unseen
// that shapes or hides text (a change of writing direction, a zero-width
// joiner or space, a tag character, any other default-ignorable code point,
// the blank Braille pattern U+2800); no private-use, surrogate or unassigned
// code point; no line or paragraph separator; and not in the form of one of
// Hermes's own notices to the bot (`[system: …`). A text or emoji
// presentation selector (U+FE0E / U+FE0F) right after an emoji is allowed.
const REFUSED_CHAR = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}⠀]/u
const PRESENTATION_SELECTOR = /^[︎️]$/
const EMOJI = /\p{Extended_Pictographic}|\p{Emoji_Presentation}/u
export const INTENT_REFUSED_HIDDEN = 'Not sent: it has hidden or control characters'
export const INTENT_REFUSED_SYSTEM = 'Not sent: it looks like a system notice'

/** Why this text may not be sent from a widget or card, or '' when it may. */
export function intentTextProblem(text) {
  const words = String(text ?? '').trim()
  if (/^\[system:/i.test(words)) return INTENT_REFUSED_SYSTEM
  let previous = ''
  for (const char of words) {
    const prior = previous
    previous = char
    if (char === '\n' || char === '\t') continue
    if (PRESENTATION_SELECTOR.test(char) && EMOJI.test(prior)) continue
    if (REFUSED_CHAR.test(char)) return INTENT_REFUSED_HIDDEN
  }
  return ''
}

/** The intent gate: null unless OUR type and token; then accept (trimmed,
 *  never truncated) or reject with a reason the frame is told. */
export function previewIntentFrom(data, token, now, lastAcceptedAt) {
  if (!isObject(data) || data.type !== INTENT_TYPE || data.token !== token) return null
  const id = typeof data.id === 'number' && Number.isSafeInteger(data.id) ? data.id : null
  const prompt = typeof data.prompt === 'string' ? data.prompt.trim() : ''
  if (!prompt) return { kind: 'reject', id, ack: { ok: false, error: 'invalid' } }
  if (prompt.length > MAX_SEND_CHARS) return { kind: 'reject', id, ack: { ok: false, error: 'too_long', maxLength: MAX_SEND_CHARS } }
  const problem = intentTextProblem(prompt)
  if (problem) return { kind: 'reject', id, ack: { ok: false, error: 'refused' }, problem }
  const elapsed = now - lastAcceptedAt
  if (lastAcceptedAt > 0 && elapsed < INTENT_THROTTLE_MS) return { kind: 'reject', id, ack: { ok: false, error: 'throttled', retryAfterMs: INTENT_THROTTLE_MS - elapsed } }
  return { kind: 'accept', id, prompt }
}

/** Where an accepted intent goes: 'send' at once only when the parent itself
 *  saw the user step into this frame (its window blurred onto the frame) in
 *  the last PREVIEW_GESTURE_MS; 'ask' otherwise (the user sees the text and
 *  clicks Send). Nothing the page reports counts. */
export function previewIntentRoute(now, lastUserAt) {
  return lastUserAt > 0 && now >= lastUserAt && now - lastUserAt <= PREVIEW_GESTURE_MS ? 'send' : 'ask'
}

export function previewAck(token, id, ack) {
  return { type: ACK_TYPE, token, id, ack }
}

// ── live widgets (ideas from dantemoon1/hermes-bot, MIT) ──────────────────
//
// Two ideas from that app's inline pages (InlinePage.swift, PageFiles.swift),
// re-implemented here:
//  - Sibling files: a page a bot saved with `<script src="chart.js">` or
//    `<link rel="stylesheet" href="look.css">` beside it is shown as words
//    with no address, so the name leads nowhere (and the no-network CSP would
//    refuse it anyway). Those files are read the same way the page is (the
//    bot's own session, `/api/fs/read-text`) and put in the tag's place as
//    inline `<script>` / `<style>`, which the CSP's 'unsafe-inline' allows; it
//    still has no 'unsafe-eval' and no network. Only plain names in the page's
//    own folder or below (letters, digits, `.`, `_`, `-` in each part, no part
//    starting with a dot, so no `..`; no scheme, no leading `/`, no query or
//    `%`), ending `.js` / `.mjs` for a script and `.css` for a stylesheet; at
//    most PREVIEW_ASSET_MAX_FILES files and PREVIEW_ASSET_MAX_BYTES together.
//    A file that cannot be read is left out and its tag fails as before. The
//    names are checked as written, but a symlink in the folder could still
//    point anywhere, so each file is kept only when the real path Hermes read
//    it from (the read's `path`, resolved with symlinks followed:
//    hermes_cli/web_server_files.py `_resolve_fs_candidate` `.resolve()`,
//    web_routers/files.py read-text `"path": str(target)`) lies inside the
//    page's own real folder (the page read's `path`). No real path on either
//    read: no file is inlined (the page itself still shows).
//  - The sent line: after the person Sends a widget's text, the app (never the
//    page) shows `Sent "<text>"` under the frame (`Waiting for <bot> to
//    finish…` with Dismiss first while the bot is busy), then `Updating…` until
//    the turn that send's own submit started has ended, then re-reads the page so the widget
//    updates in place and says `Updated`; a turn that failed (or a re-read
//    that failed) leaves only the Sent line.

export const PREVIEW_ASSET_MAX_FILES = 8
export const PREVIEW_ASSET_MAX_BYTES = 5_000_000
const ASSET_NAME_MAX = 300
const ASSET_PART = /^[A-Za-z0-9._-]+$/
// The script types a browser runs (HTML's JavaScript MIME type list), plus
// none and `module`.
const MODULE_TYPE = 'module'
const SCRIPT_TYPES = new Set([
  '', 'module', 'application/ecmascript', 'application/javascript', 'application/x-ecmascript', 'application/x-javascript',
  'text/ecmascript', 'text/javascript', 'text/javascript1.0', 'text/javascript1.1', 'text/javascript1.2', 'text/javascript1.3',
  'text/javascript1.4', 'text/javascript1.5', 'text/jscript', 'text/livescript', 'text/x-ecmascript', 'text/x-javascript'
])
// An external script (`<script src=…></script>`, nothing between the tags) or
// a `<link …>` tag.
const ASSET_TAG_RE = /<script\b((?:[^>"']|"[^"]*"|'[^']*')*)>\s*<\/script\s*>|<link\b((?:[^>"']|"[^"]*"|'[^']*')*)\/?>/gi
const TAG_ATTR_RE = /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g

function tagAttrs(raw) {
  const attrs = {}
  for (const m of String(raw || '').matchAll(TAG_ATTR_RE)) {
    const name = m[1].toLowerCase()
    if (!(name in attrs)) attrs[name] = m[2] ?? m[3] ?? m[4] ?? ''
  }
  return attrs
}

/** A name as the page gave it, as its tag is matched to its file: trimmed,
 *  without leading `./`. */
export function previewAssetKey(name) {
  let key = String(name || '').trim()
  while (key.startsWith('./')) key = key.slice(2)
  return key
}

/** The workspace path of a file a page names, or null when it is not one we
 *  read: see the header (plain parts, page folder or below, right ending). */
export function previewAssetPath(name, kind, pageRel) {
  const key = previewAssetKey(name)
  if (!key || key.length > ASSET_NAME_MAX) return null
  const parts = key.split('/')
  if (!parts.every(part => part && part[0] !== '.' && ASSET_PART.test(part))) return null
  const last = parts[parts.length - 1].toLowerCase()
  const endings = kind === 'script' ? ['.js', '.mjs'] : kind === 'style' ? ['.css'] : []
  if (!endings.some(end => last.endsWith(end))) return null
  const page = String(pageRel || '')
  const slash = page.lastIndexOf('/')
  return (slash >= 0 ? page.slice(0, slash + 1) : '') + parts.join('/')
}

/** One asset tag read: `{ kind, name, module, media }` or null when the tag
 *  is not a script or stylesheet we would read. */
function assetOf(scriptAttrs, linkAttrs) {
  if (scriptAttrs !== undefined) {
    const a = tagAttrs(scriptAttrs)
    const scriptType = String(a.type ?? '').trim().toLowerCase()
    const isModule = scriptType === MODULE_TYPE
    if (!SCRIPT_TYPES.has(scriptType) || !('src' in a)) return null
    // `nomodule` keeps a classic script from running where modules do.
    if ('nomodule' in a && !isModule) return null
    // `defer` on a classic script: it runs after the document is parsed. An
    // inline script cannot defer, so it is moved to the end of <body>
    // instead (inlinePreviewAssets). Modules already defer; `async` wins over
    // `defer` and keeps its place.
    const deferred = !isModule && 'defer' in a && !('async' in a)
    return { kind: 'script', name: previewAssetKey(a.src), module: isModule, deferred, media: '' }
  }
  const a = tagAttrs(linkAttrs)
  const rel = String(a.rel || '').toLowerCase().split(/\s+/)
  if (!rel.includes('stylesheet') || rel.includes('alternate') || !('href' in a)) return null
  return { kind: 'style', name: previewAssetKey(a.href), module: false, deferred: false, media: String(a.media || '') }
}

/** The files a page names that may be read, each once, in page order, at
 *  most PREVIEW_ASSET_MAX_FILES: `[{ kind, name, path }]`. */
export function previewAssetRefs(html, pageRel) {
  const found = []
  const seen = new Set()
  for (const m of String(html || '').matchAll(ASSET_TAG_RE)) {
    const asset = assetOf(m[1], m[2])
    if (!asset) continue
    const path = previewAssetPath(asset.name, asset.kind, pageRel)
    const key = `${asset.kind}:${asset.name}`
    if (!path || seen.has(key)) continue
    seen.add(key)
    found.push({ kind: asset.kind, name: asset.name, path, module: asset.module, deferred: asset.deferred })
    if (found.length >= PREVIEW_ASSET_MAX_FILES) break
  }
  return found
}

/** True when the assets mix a `type="module"` script with a classic `defer`
 *  one. Both run after parsing, interleaved in page order; inlined, the
 *  classic one moves to the end of <body> while the module keeps its place,
 *  so their order would change. Such a page inlines nothing (it shows as it
 *  did before sibling assets were read: inline content only). */
export function mixesModuleAndDefer(assets) {
  const list = [...(assets || [])]
  return list.some(asset => asset?.kind === 'script' && asset.module) && list.some(asset => asset?.kind === 'script' && asset.deferred)
}

const utf8Bytes = text => (typeof TextEncoder === 'function' ? new TextEncoder().encode(text).length : unescape(encodeURIComponent(text)).length)

/** The folder of a real (resolved, absolute) file path, with its trailing
 *  separator, or '' when the path is not one: `/a/b/p.html` → `/a/b/`,
 *  `C:\\w\\p.html` → `C:\\w\\`. */
export function realFolderOf(path) {
  const value = String(path || '')
  if (!value || !(value.startsWith('/') || /^[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\'))) return ''
  if (/(^|[\\/])\.\.?([\\/]|$)/.test(value)) return ''
  const cut = Math.max(value.lastIndexOf('/'), value.lastIndexOf('\\'))
  return cut >= 0 ? value.slice(0, cut + 1) : ''
}

/** True when the real path `path` is a file inside `folder` (realFolderOf),
 *  at any depth. */
export function insideRealFolder(path, folder) {
  const value = String(path || '')
  if (!folder || !value.startsWith(folder) || value.length === folder.length) return false
  return !/(^|[\\/])\.\.?([\\/]|$)/.test(value)
}

/** Read the files a page names with `read(path)` (the page's own read), one
 *  at a time, until PREVIEW_ASSET_MAX_BYTES; a file that fails, is binary or
 *  truncated, or whose real path (`result.path`) is not inside the page's
 *  real folder (`pagePath`, the page read's `path`) is left out; without a
 *  `pagePath` nothing is read. Resolves `{ 'script:name' | 'style:name': text }`. */
export async function readPreviewAssets(html, pageRel, read, { maxBytes = PREVIEW_ASSET_MAX_BYTES, pagePath = '' } = {}) {
  const files = {}
  const folder = realFolderOf(pagePath)
  if (!folder) return files
  const refs = previewAssetRefs(html, pageRel)
  if (mixesModuleAndDefer(refs)) return files
  let left = maxBytes
  for (const ref of refs) {
    if (left <= 0) break
    let result
    try {
      result = await read(ref.path)
    } catch {
      continue
    }
    if (!result || result.binary || result.truncated || typeof result.text !== 'string') continue
    // A symlink beside the page that leads out of its folder: skipped.
    if (!insideRealFolder(result.path, folder)) continue
    const bytes = utf8Bytes(result.text)
    if (bytes > left) break
    left -= bytes
    files[`${ref.kind}:${ref.name}`] = result.text
  }
  return files
}

/** The page with each read file in its tag's place (inline `<script>` keeps
 *  `type="module"`, inline `<style>` keeps `media`). A classic script that had
 *  `defer` moves to the end of <body> (or of the page when there is no
 *  `</body>`), the deferred ones in their original order, so it still runs
 *  after the document is parsed; a module (inline modules defer already) and
 *  an `async` script keep their place. A page whose files mix a module with
 *  a classic `defer` script is returned as it is (mixesModuleAndDefer). A
 *  closing tag inside the file's text is escaped so it cannot end the element
 *  early. */
export function inlinePreviewAssets(html, files) {
  const doc = String(html || '')
  if (!files || !Object.keys(files).length) return doc
  // A module and a classic `defer` script among the files: nothing is inlined
  // (mixesModuleAndDefer).
  const present = []
  for (const m of doc.matchAll(ASSET_TAG_RE)) {
    const asset = assetOf(m[1], m[2])
    if (asset && typeof files[`${asset.kind}:${asset.name}`] === 'string') present.push(asset)
  }
  if (mixesModuleAndDefer(present)) return doc
  // Where the last `</body>` is (asset tags never contain one).
  let bodyClose = -1
  for (const m of doc.matchAll(/<\/body\s*>/gi)) bodyClose = m.index
  const deferred = []
  let out = ''
  let at = 0
  let bodyCloseOut = -1
  const copy = end => {
    if (bodyClose >= at && bodyClose < end) bodyCloseOut = out.length + (bodyClose - at)
    out += doc.slice(at, end)
  }
  for (const m of doc.matchAll(ASSET_TAG_RE)) {
    copy(m.index)
    at = m.index + m[0].length
    const asset = assetOf(m[1], m[2])
    const text = asset ? files[`${asset.kind}:${asset.name}`] : undefined
    if (typeof text !== 'string') {
      out += m[0]
      continue
    }
    if (asset.kind === 'script') {
      const body = text.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--')
      const tag = `<script${asset.module ? ' type="module"' : ''}>${body}</script>`
      if (asset.deferred) deferred.push(tag)
      else out += tag
      continue
    }
    const media = asset.media && !/["<>]/.test(asset.media) ? ` media="${asset.media}"` : ''
    out += `<style${media}>${text.replace(/<\/(style)/gi, '<\\/$1')}</style>`
  }
  copy(doc.length)
  if (!deferred.length) return out
  const tail = deferred.join('')
  return bodyCloseOut >= 0 ? out.slice(0, bodyCloseOut) + tail + out.slice(bodyCloseOut) : out + tail
}

/** The words of the sent line on one line: every run of white space one
 *  space. */
export function sentLineWords(words) {
  return String(words || '').split(/\s+/).filter(Boolean).join(' ')
}

/** The line under a widget after its Send: `{ words, status }`. Status:
 *  'waiting' (held: the bot is busy, session.js sendIntent; the only status
 *  with Dismiss), 'sending' (its submit is going out or about to: it can no
 *  longer be dismissed), 'updating' (sent;
 *  its turn runs), 'reading' (that turn ended; the page is read again),
 *  'updated', 'sent' (no receipt named its turn: only the Sent words, never
 *  `Updated`, while the page is re-read after every turn end for 10 minutes),
 *  or 'failed' (the turn failed, was lost, or no end was seen in 10 minutes:
 *  only the Sent words stay). The turn followed is the one the intent's own
 *  receipt names (its submission id or stored user row, matched against the
 *  completion's `persisted_turn`; sendIntent's `ended`), never a count of
 *  turn ends, so another turn cannot pass for it. */
export function startSentLine(words, status = 'updating') {
  return { words: String(words || ''), status }
}

/** The state words of a sent line, or '' (Sent words only). */
export function sentLineState(line, botName) {
  const status = line?.status
  if (status === 'waiting') return `Waiting for ${String(botName || '').trim() || 'the bot'} to finish…`
  if (status === 'sending') return 'Sending…'
  if (status === 'updating' || status === 'reading') return 'Updating…'
  if (status === 'updated') return 'Updated'
  return ''
}
