// The override's glue on top of the reference layout CSS (styles-ref.ts):
// how its classes sit inside Hermes's panes, and the override's own features
// (pins, filters, sections, jobs, Slack, hover actions, work rows, markdown
// inside bubbles, question cards) drawn in the same idiom. Written in the
// reference's own units and token names and run through the same refCss()
// adapter, so it is scoped, uses the same --g-* tokens and is divided by
// Hermes's zoom exactly like the reference rules. It comes last in CSS, so
// it wins ties.

import { refCss } from './styles-ref'

const ADAPT_SRC = /* css */ `
/* ── the override's own tokens ──────────────────────────────────────── */
/* Bot bubbles are one flat fill; the open bot's row is a rounded neutral
   highlight (hover a lighter one); a selected pin is fainter still. */
:root {
  --color-bubble-agent-flat: #F0F0F0;
  --color-row-selected: #0000000D;
  --color-row-hover: #00000008;
  --color-row-selected-solid: #E9E9E9;
  --color-row-hover-solid: #EEEEEE;
  --color-pin-selected: #00000008;
  --color-code-block: #FAFAFA;
  --color-ftile-page: #FFFFFF;
  --color-ftile-line: #0000001F;
  --color-sheet-grid: #0000000F;
  --color-sheet-head: #FAFAFA;
  --color-sheet-focus: #2F7BF6;
}
:root[data-theme='dark'] {
  --color-src-dark-ink: var(--color-text-primary);
  --color-bubble-agent-flat: #242424;
  --color-row-selected: #FFFFFF12;
  --color-row-hover: #FFFFFF0A;
  --color-row-selected-solid: #1E1E1E;
  --color-row-hover-solid: #181818;
  --color-pin-selected: #FFFFFF0A;
  --color-code-block: #1A1A1A;
  --color-ftile-page: #2A2A2A;
  --color-ftile-line: #FFFFFF26;
  --color-sheet-grid: #FFFFFF14;
  --color-sheet-head: #1C1C1C;
  --color-sheet-focus: #4C8DFF;
}

/* ── panes ──────────────────────────────────────────────────────────── */
/* The roster fills Hermes's sidebar zone (its width is Hermes's); Hermes
   draws the sidebar | workspace hairline itself. */
.gbo-roster.sidebar { width: 100%; border-right: 0; }
.sidebar__titlebar { -webkit-app-region: drag; }
.sidebar__controls { -webkit-app-region: no-drag; }
.gbo-ws { position: relative; display: flex; overflow: hidden; background: var(--color-bg-chrome); }
.gbo-ws .chat { min-width: 0; }

/* Icons inside the reference's round and plain buttons. */
.icon-btn svg, .composer__btn svg, .composer__cta svg { width: 16px; height: 16px; flex: none; }
.icon-btn > svg { opacity: 0.66; }
.composer__btn > svg { opacity: 0.56; }
.icon-btn.is-on { background: var(--color-bg-active); }
.icon-btn:disabled { opacity: 0.4; cursor: default; }
.icon-btn--plain { color: var(--color-text-primary); }

/* ── roster: search field (with the filters), sections, rows ────────── */
.gbo-search-row { padding: 0 12px 8px; }
.gbo-search.text-input { display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 4px 0 10px; cursor: text; }
.gbo-search.text-input:focus-within { border-color: var(--color-border-focus); box-shadow: 0 0 0 3px #1E86FC22; }
.gbo-search > svg { width: 14px; height: 14px; opacity: 0.56; flex: none; }
.gbo-search input { flex: 1 1 0; min-width: 0; height: 100%; border: 0; outline: none; padding: 0; background: transparent; color: var(--color-ink); }
.gbo-search input::placeholder { color: var(--color-text-quaternary); }
.gbo-search-filter { position: relative; display: inline-flex; flex: none; }
.gbo-search-filter .icon-btn.has-filters { color: var(--color-border-focus); background: var(--color-bg-hover); }
.gbo-search-filter .gbo-filter-count { right: -2px; top: -4px; transform: none; }

.bot-list + .bot-list, .pinned + .bot-list { margin-top: 2px; }
.gbo-section-head {
  display: flex; align-items: center; gap: 6px; width: 100%; padding: 14px 8px 6px;
  font-size: 13px; line-height: 18px; letter-spacing: 0.195px; color: var(--color-text-secondary); text-align: left;
}
.bot-list:first-child > .gbo-section-head, .pinned + .bot-list > .gbo-section-head { padding-top: 4px; }
.gbo-section-head:hover { color: var(--color-text-primary); }
.gbo-section-head svg { order: 1; width: 12px; height: 12px; opacity: 0; transition: transform 160ms var(--ease-out), opacity 120ms; }
.gbo-section-head:hover svg, .gbo-section-head:focus-visible svg, .gbo-section-head[aria-expanded="false"] svg { opacity: 0.66; }
.gbo-section-head[aria-expanded="false"] svg { transform: rotate(-90deg); }
.gbo-section-head .gbo-count { order: 2; margin-left: auto; font-size: 12px; color: var(--color-text-tertiary); opacity: 0; transition: opacity 120ms; }
.gbo-section-head:hover .gbo-count, .gbo-section-head:focus-visible .gbo-count { opacity: 1; }
.gbo-section-head:disabled { cursor: default; }
.gbo-section-head.is-rooms { padding-right: 4px; }
.gbo-section-head.is-rooms .icon-btn--plain { width: 22px; height: 22px; }
.gbo-section-edit { padding: 10px 4px 4px; }
.gbo-section-input {
  width: 100%; height: 28px; padding: 0 8px; border-radius: 8px; border: 1px solid var(--color-border-focus);
  background: transparent; color: var(--color-ink); font-size: 13px; line-height: 18px; outline: none;
}
.gbo-section-input::placeholder { color: var(--color-text-quaternary); }

.bot-row { color: inherit; text-align: left; }
.bot-row:hover { background: var(--color-row-hover); }
.bot-row.is-selected { background: var(--color-row-selected); }
.bot-row.is-dim { opacity: 0.55; }
.bot-row.is-hidden { opacity: 0.6; }
.gbo-row-line { display: flex; align-items: center; gap: 4px; min-width: 0; }
.gbo-row-line > .bot-row__name { flex: 0 1 auto; min-width: 0; }
.gbo-row-line > svg, .gbo-row-line .gbo-attn, .gbo-row-line .gbo-row-flag { width: 12px; height: 12px; flex: none; color: var(--color-text-tertiary); }
.gbo-row-line .gbo-attn { color: var(--color-warn); }
.gbo-row-line .gbo-attn svg, .gbo-row-line .gbo-row-flag svg { width: 100%; height: 100%; display: block; }
/* The unread dot, Grok Bot's look: the plugin's own unread dot (Unread.tsx,
   Spec 106) at the row's right edge, vertically centred, as a small blue dot.
   A pinned tile has no right edge: the same dot sits on its avatar, ringed in
   the sidebar colour. The hover ⋯ button covers the row's dot while it shows. */
.gbo-unread-dot { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 8px; height: 8px; margin: 0 4px 0 2px; line-height: 0; }
.gbo-unread-dot > span { display: inline-flex; line-height: 0; }
.gbo-unread-dot [role="status"] { display: block; width: 8px; height: 8px; border-radius: 50%; border-width: 0; }
.gbo-unread-dot [role="status"][data-gbo-unread="true"] { background: var(--color-bot-blue); }
/* Hermes's running cue (RunningDot): the same status dot in its working,
   stalled or background state, on the avatar's top right, ringed in the
   sidebar colour; independent of the unread dot. */
.gbo-run-dot { display: none; position: absolute; right: -1px; top: -1px; line-height: 0; }
.gbo-run-dot:has([role="status"][class*="ui-accent"]), .gbo-run-dot:has([role="status"][class*="ui-text-tertiary"]), .gbo-run-dot:has([role="status"][class*="amber"]) { display: inline-flex; }
.gbo-run-dot > span { display: inline-flex; line-height: 0; }
.pinned__avatar .gbo-run-dot { right: auto; left: 4px; top: 4px; }
.gbo-run-dot [role="status"] { width: 8px; height: 8px; border-radius: 50%; box-shadow: 0 0 0 2.5px var(--color-bg-sidebar); }
.bot-row:hover .gbo-run-dot [role="status"] { box-shadow: 0 0 0 2.5px var(--color-row-hover-solid); }
.bot-row.is-selected .gbo-run-dot [role="status"] { box-shadow: 0 0 0 2.5px var(--color-row-selected-solid); }
.pinned__avatar .gbo-unread-dot { position: absolute; right: 4px; top: 4px; margin: 0; }
.pinned__avatar .gbo-unread-dot [role="status"] { box-shadow: 0 0 0 2.5px var(--color-bg-sidebar); }
.gbo-pin:hover .gbo-unread-dot [role="status"] { box-shadow: 0 0 0 2.5px var(--color-row-hover-solid); }
.gbo-pin.is-selected .gbo-unread-dot [role="status"] { box-shadow: 0 0 0 2.5px var(--color-row-selected-solid); }
/* "More unreads": a floating blue pill over the roster's scroll area while
   an unread row is scrolled out of view above (top) or below (bottom); a
   click scrolls to the nearest one (UnreadPill.tsx). Its fill is a darker
   blue than the dot so white text reads at 5.4:1 (hover 6.6:1); the dot
   keeps the accent blue. */
.gbo-unread-pill {
  position: absolute; left: 50%; transform: translateX(-50%); z-index: 6; top: 8px;
  display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 13px 0 10px; border: 0; border-radius: 999px;
  background: #1366D6; color: #FFFFFF; font-size: 13px; font-weight: 500; line-height: 18px; letter-spacing: -0.08px; white-space: nowrap;
  box-shadow: 0 2px 10px #1366D64D, 0 0 0 0.5px #0000001A; cursor: pointer;
}
.gbo-unread-pill.is-down { top: auto; bottom: 8px; }
.gbo-unread-pill:hover { background: #0B59BE; }
.gbo-unread-pill:focus-visible { outline: 2px solid #FFFFFF; outline-offset: -4px; }
.gbo-unread-pill svg { width: 14px; height: 14px; flex: none; }
.gbo-unread-pill-down { display: inline-flex; transform: rotate(180deg); }
.gbo-room-row .bot-row__avatar { width: 36px; justify-content: center; }
.gbo-row-more {
  position: absolute; right: 8px; top: 50%; transform: translateY(-50%); width: 28px; height: 28px; opacity: 0;
  background: var(--color-bg-pane); box-shadow: var(--shadow-pill);
}

/* Pinned bots: the reference's one centred tile; two to four share the row. */
.pinned.gbo-pins { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 4px; }
.pinned.gbo-pins.is-1 { display: flex; justify-content: center; }
.gbo-pin-wrap { min-width: 0; display: flex; justify-content: center; }
.pinned__tile { color: inherit; max-width: 100%; border: 0; outline: none; box-shadow: none; }
.pinned__tile:hover, .pinned__tile.is-selected { background: var(--color-pin-selected); }
/* Keyboard focus on a pin or row: a soft neutral ring inside the tile, never
   the blue box; none at all while the roster is being used with the mouse
   (data-gbo-pointer, set by the roster until the next Tab or arrow key). */
.pinned__tile:focus-visible, .bot-row:focus-visible { outline: none; box-shadow: inset 0 0 0 1.5px var(--color-border-primary); }
.gbo-roster[data-gbo-pointer] .pinned__tile:focus-visible, .gbo-roster[data-gbo-pointer] .bot-row:focus-visible { box-shadow: none; }
.pinned:not(.is-1) .pinned__tile { width: 100%; padding: 6px 4px 4px; }
.pinned:not(.is-1) .pinned__label { width: 100%; }
.pinned__tile.is-dim { opacity: 0.55; }
.pinned__tile[aria-current="true"] .pinned__label { font-weight: 500; }

.gbo-roster-empty { padding: 24px 16px; font-size: 13px; line-height: 18px; color: var(--color-text-secondary); text-align: center; }
.gbo-hidden-head { margin-top: 6px; border-top: 0.5px solid var(--color-border-tertiary); }
.gbo-source-retry { margin: 0 12px 8px; border-radius: 12px; font-size: 13px; line-height: 18px; }
.account__btn { cursor: default; }
.account__btn:hover { background: none; }
/* The footer: initials, the person's name (ellipsis when long) and, at the
   right, the round Hermes settings button in the top row's style. */
.gbo-roster-foot .account__btn { padding-right: 0; }
.gbo-roster-foot .account__initials { letter-spacing: 0; }
.gbo-foot-btn { color: var(--color-text-primary); }

/* The NEW line: a thin red rule with a small red "NEW" in the middle, above
   the first unread bot message (and above that message's time line). */
.gbo-new-line {
  align-self: stretch; display: flex; align-items: center; gap: 12px; padding-top: 6px;
  color: var(--color-danger); font-size: 11px; font-weight: 600; line-height: 14px; letter-spacing: 0.4px; user-select: none;
}
.gbo-new-line::before, .gbo-new-line::after { content: ''; flex: 1 1 0; height: 1px; background: currentColor; opacity: 0.5; }

/* ── chat header ────────────────────────────────────────────────────── */
.chat__header { -webkit-app-region: drag; }
.chat__header > * { -webkit-app-region: no-drag; }
/* The sidebar toggle while Hermes's sidebar is collapsed: past the
   window's traffic lights. */
.gbo-head-left { position: absolute; left: 76px; top: 18px; display: flex; }
.chat__pill { color: inherit; }
.share-btn { white-space: nowrap; }
.chat__header-right .icon-btn--bordered { color: var(--color-text-primary); }

/* ── transcript: groups, bubbles, hover times and actions ───────────── */
.transcript.gbo-oscroll-view { position: absolute; inset: 0; }
.gbo-room-transcript.transcript { position: relative; inset: auto; flex: 1 1 0; min-height: 0; }
.transcript__col > .gbo-msg { max-width: 100%; }
.gbo-msg { position: relative; display: flex; flex-direction: column; max-width: 100%; min-width: 0; }
.group.is-right > .gbo-msg, .transcript__col > .gbo-msg.is-user { align-items: flex-end; align-self: flex-end; }
.group.is-left > .gbo-msg { align-items: flex-start; }
.gbo-msg:has(> .gbo-edit) { align-self: stretch; }
/* Bot bubbles: flat, no sheen, ring or shadow. User bubbles keep the
   reference's look in the bot's colour. */
.bubble.is-agent { background: var(--color-bubble-agent-flat); box-shadow: none; border: 0; }
/* A structured reply (a list, code, a table, a quote) gets a roomier bubble;
   a quick texting reply keeps the tight one. */
.bubble.is-agent:has(.md :is(ul, ol, table, blockquote, .gbo-code)) { padding: 10px 14px; }
.bubble.is-user { color: var(--gbo-tint-fg, #FFFFFF); }
.bubble.is-user a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
.bubble.is-user code { background: #FFFFFF2E; border-radius: 4px; padding: 1px 4px; font-family: var(--font-mono-stack); font-size: 13px; }
/* The live caret of a streaming reply (it renders formatted as it types,
   core/streamSafe.js): after the last line of text, inline, so it never adds
   a line and finishing the reply moves nothing. Not on the reference's
   ".md > :last-child" box, which would sit on a line of its own. */
.bubble.is-streaming .md > :last-child::after { content: none; }
.bubble.is-streaming .md > :last-child > :is(p, h1, h2, h3, h4, h5, h6):last-child::after,
.bubble.is-streaming .md > :last-child > :is(ul, ol):last-child > li:last-child::after,
.bubble.is-streaming .md > .gbo-plain:last-child::after {
  content: ''; display: inline-block; width: 7px; height: 7px; margin-left: 4px; border-radius: 50%;
  background: currentColor; opacity: 0.4; vertical-align: middle; animation: breathe 1s ease-in-out infinite;
}
/* Copy, react, edit, rewind, regenerate: a small pill that floats beside the
   message (right of a bot message, left of yours), level with its last line,
   while it is pointed at. Out of flow and the same box hovered or not, so it
   never moves the transcript; beside the message, so it never covers the next
   bubble's text (it used to float under the message, over the next bubble).
   When the message is about as wide as the column (a narrow window), the
   pill is kept on screen (cqw of .transcript__col, plus the transcript's side
   padding): it then sits over the empty hover-time slot beside the bubble and
   the bubble's own side padding, not over its text. */
.transcript__col { container-type: inline-size; }
.gbo-msg > .gbo-msg-actions {
  position: absolute; top: auto; bottom: 0; z-index: 3; display: flex; flex-wrap: nowrap; width: max-content; align-items: center; gap: 2px; margin: 0; padding: 2px;
  border-radius: var(--radius-full); background: var(--color-bg-pane); border: 0.5px solid var(--color-border-tertiary); box-shadow: var(--shadow-pill);
  opacity: 0; pointer-events: none; transition: opacity 120ms var(--ease-out);
}
.gbo-msg:hover > .gbo-msg-actions, .gbo-msg:focus-within > .gbo-msg-actions { opacity: 1; pointer-events: auto; }
.gbo-msg.is-bot > .gbo-msg-actions { left: min(calc(100% + 4px), calc(100cqw + 12px - 76px)); }
.gbo-msg.is-user > .gbo-msg-actions { right: min(calc(100% + 4px), calc(100cqw + 12px - 100px)); }
.gbo-msg-actions .gbo-icon-btn { width: 22px; height: 22px; font-size: 13px; }
.gbo-msg-actions .gbo-icon-btn svg { width: 14px; height: 14px; }
.gbo-msg-meta { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 4px; padding: 0 4px; font-size: 12px; line-height: 16px; letter-spacing: 0.12px; color: var(--color-text-tertiary); }
.gbo-msg-failed { color: var(--color-danger-text); }
.gbo-reactions { margin-top: 4px; }
.gbo-reaction { height: 22px; padding: 0 7px; border: 0; border-radius: var(--radius-full); background: var(--color-bg-elevated); box-shadow: var(--color-border-tertiary) 0 0 0 0.5px inset; font-size: 12px; }
.gbo-reaction.is-mine { box-shadow: var(--color-border-focus) 0 0 0 1px inset; }
.gbo-attach-chips { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; margin-bottom: 4px; }
.gbo-chip {
  display: inline-flex; align-items: center; gap: 6px; padding: 2px 8px; border-radius: var(--radius-full);
  background: var(--color-bg-elevated); box-shadow: var(--color-border-tertiary) 0 0 0 0.5px inset;
  font-size: 12px; line-height: 16px; letter-spacing: 0.12px; color: var(--color-text-secondary);
}
.gbo-chip button { border: 0; background: transparent; padding: 0; line-height: 0; color: inherit; cursor: pointer; }
.gbo-chip svg { width: 12px; height: 12px; }
.gbo-edit { display: flex; flex-direction: column; gap: 6px; align-self: stretch; }
.gbo-confirm { font-size: 13px; line-height: 18px; color: var(--color-text-secondary); }

/* Bot markdown goes through Hermes's own renderer (.aui-md, sized for its
   13px conversation text); inside a bubble it takes the reference's
   markdown rules at the bubble's own size and rhythm. */
.md .aui-md {
  --paragraph-gap: 10px; --conversation-text-font-size: 15px; --dt-line-height: 22px;
  font: inherit; color: inherit; letter-spacing: inherit; max-width: none; width: auto; overflow: visible;
}
.md .aui-md :is(p, li, ul, ol, blockquote, table, dl) { font-size: inherit; line-height: inherit; letter-spacing: inherit; }
.md .aui-md > *, .md .aui-md :is(p, ul, ol, blockquote, pre, h1, h2, h3, h4, table) { margin: 0; }
.md .aui-md > * + *,
.md .aui-md :is(p, ul, ol, blockquote, pre, h1, h2, h3, h4, table, div) + :is(p, ul, ol, blockquote, pre, h1, h2, h3, h4, table, div) { margin-top: 10px; }
.md .aui-md :is(ul, ol) { padding-left: 22px; }
.md .aui-md ul { list-style: disc; }
.md .aui-md ol { list-style: decimal; }
.md .aui-md li { margin: 0; padding-left: 0; }
.md .aui-md li + li { margin-top: 4px; }
.md .aui-md li > p { margin: 0; }
.md .aui-md li::marker { color: var(--color-text-tertiary); }
.md .aui-md a { color: var(--color-text-primary); font-weight: inherit; text-decoration: underline; text-decoration-color: var(--color-border-primary); text-underline-offset: 2px; }
.md .aui-md a:hover { text-decoration-color: currentColor; }
/* Source links (ui/SourceLink.tsx): the service's logo in a fixed 14px box,
   then the underlined text; the logo is never underlined (the anchor has no
   decoration, only the text span) and the box never shifts the line. In
   dark, a mark too dark for the bubble (GitHub, X, Notion …) takes the text
   colour. */
.md .aui-md a.gbo-src, .md a.gbo-src { color: var(--color-text-primary); text-decoration: none; white-space: nowrap; border-radius: 4px; }
.gbo-src-icon {
  display: inline-block; width: 14px; height: 14px; margin-right: 4px; vertical-align: -2px;
  line-height: 0; color: var(--gbo-src-color, var(--color-text-secondary));
}
.gbo-src-icon svg { width: 14px; height: 14px; display: block; }
.gbo-src-icon.is-web { color: var(--color-text-secondary); }
.gbo-src-icon.is-light-on-dark { color: var(--color-src-dark-ink, var(--gbo-src-color)); }
.gbo-src-text { white-space: normal; text-decoration: underline; text-decoration-color: var(--color-border-primary); text-underline-offset: 2px; }
.gbo-src:hover .gbo-src-text { text-decoration-color: currentColor; }
.gbo-src:focus-visible, a.gbo-src-host:focus-visible { outline: 2px solid var(--color-border-focus); outline-offset: 2px; }
/* A bare URL in a heading or table header (SourceLink.tsx enhanceSourceLinks):
   React's URL text stays in the anchor at size 0; the short label shows at
   the anchor's measured size. */
a.gbo-src-host.is-bare { font-size: 0; }
a.gbo-src-host.is-bare .gbo-src-label { font-size: var(--gbo-src-label-size, 15px); }
.md .aui-md :is(strong, b) { font-weight: 600; color: inherit; }
.md .aui-md :is(h1, h2, h3, h4, h5, h6) { font-size: 15px; line-height: 22px; font-weight: 600; letter-spacing: inherit; color: inherit; }
.md .aui-md h1 { font-size: 17px; line-height: 24px; }
/* A bold label line ("**Status**", texting-style v2) and a heading read as a
   small section head: more room above, its list close below (Rakazo's
   headings: ~0.9em above, ~0.35em below). */
.md .aui-md > * + :is(p:has(> strong:first-child), h1, h2, h3, h4, h5, h6) { margin-top: 14px; }
.md .aui-md :is(p:has(> strong:first-child), h1, h2, h3, h4, h5, h6) + :is(ul, ol) { margin-top: 5px; }
.md .aui-md blockquote { padding-left: 10px; border-left: 2px solid var(--color-border-primary); color: var(--color-text-secondary); font-style: normal; }
/* Inline code is a chip: the code-block surface with a hairline edge, so it
   reads on the grey bubble too (spacing pass, measured against Rakazo's chat
   markdown: 1px edge, ~0.35em radius, ~0.08em 0.32em padding). */
.md .aui-md :not(pre) > code {
  font-family: var(--font-mono-stack); font-size: 13px; font-weight: inherit; line-height: inherit; color: inherit;
  background: var(--color-code-block); padding: 1px 5px; border-radius: 5px; box-shadow: var(--color-border-tertiary) 0 0 0 1px inset;
  -webkit-box-decoration-break: clone; box-decoration-break: clone;
}
.md .aui-md code::before, .md .aui-md code::after { content: none; }
.md .aui-md pre {
  background: var(--color-bg-subtle); border-radius: var(--radius-sm); padding: 8px 12px; overflow-x: auto;
  font-family: var(--font-mono-stack); font-size: 13px; line-height: 20px; letter-spacing: 0.15px; color: var(--color-text-secondary);
}
.md .aui-md pre code { background: none; padding: 0; border-radius: 0; font-size: inherit; }
.md .aui-md hr { border: 0; border-top: 1px solid var(--color-border-tertiary); }
.md .aui-md table { border-collapse: collapse; font-size: 14px; line-height: 20px; }
.md .aui-md :is(th, td) { border-bottom: 0.5px solid var(--color-border-secondary); padding: 4px 10px 4px 0; text-align: left; vertical-align: top; }
.md .aui-md img { max-width: 100%; border-radius: 8px; }
/* Small images and emoji inside a line of text sit on the text. */
.md .aui-md :is(p, li) > img { display: inline-block; height: 1.15em; width: auto; vertical-align: -0.2em; border-radius: 3px; }
/* Your markdown (batch 43 item 4a) keeps the bubble's own colours: links,
   markers, quotes and code take the bubble's text colour, not the bot
   bubble's greys. */
.bubble.is-user .md .aui-md, .bubble.is-user .md .aui-md :is(a, a:hover, blockquote, strong, b, h1, h2, h3, h4) { color: inherit; }
.bubble.is-user .md .aui-md a { text-decoration-color: currentColor; }
.bubble.is-user .md .aui-md li::marker { color: inherit; opacity: 0.75; }
.bubble.is-user .md .aui-md blockquote { border-left-color: currentColor; opacity: 0.85; }
.bubble.is-user .md .aui-md :not(pre) > code { background: #FFFFFF2E; box-shadow: none; }
.bubble.is-user .md .aui-md pre { background: #0000001F; color: inherit; max-width: 100%; }
.bubble.is-user .md .aui-md :is(th, td) { border-bottom-color: #FFFFFF40; }
.gbo-media { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
/* Files a bot sends (ui/Media.tsx FileCard): one card each under the
   bubble, stacked 8px apart; a white rounded card with a soft ring and
   shadow (a ring only in dark), a tile by type (ui/FileIcons.tsx: a white
   sheet with grid lines and a green band for a spreadsheet, red for PDF,
   blue for documents; #38's grey document tile for text and the rest), the
   name in medium weight, the size small and grey, a round download button. */
.gbo-files { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; margin-top: 6px; max-width: 100%; }
.gbo-file-card {
  position: relative; display: flex; align-items: center; width: 220px; max-width: 100%; min-width: 0; border-radius: 16px;
  background: var(--color-bg-elevated); color: var(--color-text-primary); box-shadow: var(--shadow-card);
}
.gbo-file-card-main {
  display: flex; align-items: center; gap: 12px; flex: 1 1 auto; min-width: 0; padding: 12px 14px; border: 0; border-radius: inherit;
  background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.gbo-file-card-main:focus-visible { outline: 2px solid var(--color-border-focus); outline-offset: 2px; }
.gbo-file-card.is-error .gbo-file-card-main { cursor: default; }
.gbo-file-card-icon {
  flex: none; display: grid; place-items: center; width: 36px; height: 44px; border-radius: 8px;
  background: var(--color-bg-subtle); box-shadow: var(--color-border-tertiary) 0 0 0 0.5px inset; color: var(--color-text-quaternary);
}
.gbo-file-card-icon svg { width: 24px; height: 24px; }
.gbo-file-card-icon:is(.is-sheet, .is-pdf, .is-image, .is-doc) { background: none; box-shadow: none; }
.gbo-file-card-icon:is(.is-sheet, .is-pdf, .is-image, .is-doc) svg { width: 36px; height: 44px; }
.gbo-ftile-page { fill: var(--color-ftile-page); }
.gbo-ftile-line { fill: none; stroke: var(--color-ftile-line); stroke-width: 1; }
.gbo-ftile-edge { fill: none; stroke: var(--color-ftile-line); stroke-width: 1; }
.gbo-file-card-text { display: flex; flex-direction: column; min-width: 0; }
.gbo-file-card-name { font-size: 14px; line-height: 20px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gbo-file-card-size { font-size: 12px; line-height: 16px; letter-spacing: 0.12px; color: var(--color-text-tertiary); }
.gbo-file-card-save {
  flex: none; display: grid; place-items: center; width: 30px; height: 30px; margin-right: 12px; padding: 0; border: 0; border-radius: var(--radius-full);
  background: transparent; color: var(--color-text-tertiary); cursor: pointer; transition: color 120ms var(--ease-out), background 120ms var(--ease-out);
}
.gbo-file-card-save svg { width: 18px; height: 18px; }
.gbo-file-card:hover .gbo-file-card-save, .gbo-file-card:focus-within .gbo-file-card-save { color: var(--color-text-secondary); }
.gbo-file-card-save:hover { background: var(--color-bg-hover); color: var(--color-text-primary); }
.gbo-file-card-save:focus-visible { outline: 2px solid var(--color-border-focus); outline-offset: 1px; }
/* The file viewer (ui/FileViewer.tsx): a large rounded panel over the chat;
   a header with the close X left, the name in a pill centred, the row count
   and a round download button right; the body fills the rest. */
.gbo-viewer {
  position: relative; display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; overflow: hidden;
  border-radius: 16px; background: var(--color-bg-elevated); color: var(--color-text-primary); box-shadow: var(--shadow-card);
  font-size: 14px; line-height: 20px;
}
.gbo-modal-fallback.is-viewer { padding: 16px; place-items: stretch; }
.gbo-modal-fallback.is-viewer > .gbo-viewer { width: auto; height: auto; }
.gbo-viewer-head { position: relative; flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 52px; padding: 0 12px; }
.gbo-viewer-close, .gbo-viewer-save {
  flex: none; display: grid; place-items: center; width: 34px; height: 34px; padding: 0; border: 0; border-radius: var(--radius-full);
  background: transparent; box-shadow: var(--color-border-tertiary) 0 0 0 0.5px inset; color: var(--color-text-secondary); cursor: pointer;
}
.gbo-viewer-close svg, .gbo-viewer-save svg { width: 18px; height: 18px; }
.gbo-viewer-close:hover, .gbo-viewer-save:hover { background: var(--color-bg-hover); color: var(--color-text-primary); }
.gbo-viewer-close:focus-visible, .gbo-viewer-save:focus-visible, .gbo-viewer-pill:focus-visible { outline: 2px solid var(--color-border-focus); outline-offset: 1px; }
.gbo-viewer-name {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); max-width: calc(100% - 320px); margin: 0; padding: 7px 14px;
  overflow: hidden; white-space: nowrap; text-overflow: ellipsis; border-radius: var(--radius-full); background: var(--color-bg-elevated);
  box-shadow: var(--color-border-tertiary) 0 0 0 0.5px inset; font-size: 14px; line-height: 20px; font-weight: 500; color: var(--color-text-primary);
}
.gbo-viewer-tools { display: flex; align-items: center; gap: 10px; margin-left: auto; }
.gbo-viewer-meta { color: var(--color-text-tertiary); font-size: 12px; line-height: 16px; white-space: nowrap; }
.gbo-viewer-pill {
  height: 28px; padding: 0 12px; border: 0; border-radius: var(--radius-full); background: var(--color-bubble-agent-flat);
  box-shadow: var(--color-border-secondary) 0 0 0 0.5px inset; color: var(--color-text-secondary); font: inherit; font-size: 12px; cursor: pointer;
}
.gbo-viewer-pill:hover { color: var(--color-text-primary); background: var(--color-bg-secondary-hover); }
.gbo-viewer-main { position: relative; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; border-top: 0.5px solid var(--color-border-tertiary); }
.gbo-viewer-loading { margin: auto; color: var(--color-text-tertiary); font-size: 13px; }
.gbo-viewer-note { flex: none; padding: 8px 16px; color: var(--color-text-tertiary); font-size: 12px; line-height: 16px; }
.gbo-viewer-panel { margin: auto; display: flex; flex-direction: column; align-items: center; gap: 8px; max-width: 420px; padding: 24px; text-align: center; }
.gbo-viewer-panel-tile { display: grid; place-items: center; width: 44px; height: 54px; margin-bottom: 6px; color: var(--color-text-quaternary); }
.gbo-viewer-panel-tile svg { width: 44px; height: 54px; }
.gbo-viewer-panel-tile:is(.is-file, .is-text) svg { width: 36px; height: 36px; }
.gbo-viewer-panel-title { font-size: 15px; line-height: 22px; font-weight: 600; }
.gbo-viewer-panel-text { color: var(--color-text-secondary); font-size: 13px; line-height: 19px; overflow-wrap: anywhere; }
.gbo-viewer-panel-save { margin-top: 8px; }
.gbo-viewer-text { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.gbo-viewer .gbo-file-preview { flex: 1 1 auto; max-height: none; min-height: 0; border-radius: 0; padding: 16px 20px; }
.gbo-file-preview { overflow: auto; margin: 0; background: var(--color-code-block); color: var(--color-text-primary); }
pre.gbo-file-preview.is-mono { font-family: var(--font-mono-stack); font-size: 13px; line-height: 20px; white-space: pre-wrap; overflow-wrap: anywhere; }
.gbo-viewer-pdf { flex: 1 1 auto; width: 100%; min-height: 0; border: 0; background: #FFFFFF; }
.gbo-viewer-image { flex: 1 1 auto; min-height: 0; overflow: hidden; display: flex; background: var(--color-code-block); }
.gbo-viewer-image.is-zoomed { overflow: auto; }
.gbo-viewer-image-hit { display: flex; align-items: center; justify-content: center; flex: 1 1 auto; min-width: 0; min-height: 0; padding: 16px; border: 0; background: none; cursor: zoom-in; }
.gbo-viewer-image.is-zoomed .gbo-viewer-image-hit { flex: none; min-width: 100%; min-height: 100%; cursor: zoom-out; }
.gbo-viewer-image-hit img { display: block; max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 4px; }
.gbo-viewer-image.is-zoomed .gbo-viewer-image-hit img { max-width: none; max-height: none; }
.gbo-viewer-image-hit:focus-visible { outline: 2px solid var(--color-border-focus); outline-offset: -2px; }
/* Spreadsheets: a hint strip (the selected cell's full value when one is
   picked), the grid (row numbers and the header row sticky; fixed-height
   rows so only the visible ones are drawn), sheet tabs at the bottom. */
.gbo-sheet { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.gbo-sheet-hint {
  flex: none; display: flex; align-items: center; gap: 12px; min-height: 36px; padding: 0 8px 0 16px; background: var(--color-sheet-head);
  border-bottom: 0.5px solid var(--color-border-tertiary); color: var(--color-text-tertiary); font-size: 12px; line-height: 16px;
}
.gbo-sheet-hint-text { flex: 1 1 auto; min-width: 0; display: flex; gap: 8px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.gbo-sheet-ref { flex: none; color: var(--color-text-secondary); font-weight: 600; }
.gbo-sheet-value { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--color-text-primary); }
.gbo-sheet-hint.is-open { align-items: flex-start; padding-top: 8px; padding-bottom: 8px; }
.gbo-sheet-hint.is-open .gbo-sheet-hint-text { white-space: normal; }
.gbo-sheet-hint.is-open .gbo-sheet-value { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 160px; overflow: auto; }
.gbo-sheet-cap { flex: none; color: var(--color-text-secondary); }
.gbo-sheet-copied { flex: none; color: var(--color-text-secondary); font-weight: 500; }
.gbo-sheet-copied:empty { display: none; }
.gbo-sheet-expand {
  flex: none; display: grid; place-items: center; width: 26px; height: 26px; padding: 0; border: 0; border-radius: var(--radius-full);
  background: transparent; color: var(--color-text-tertiary); cursor: pointer;
}
.gbo-sheet-expand svg { width: 14px; height: 14px; transition: transform 120ms var(--ease-out); }
.gbo-sheet-expand[aria-expanded="true"] svg { transform: rotate(180deg); }
.gbo-sheet-expand:hover { background: var(--color-bg-hover); color: var(--color-text-primary); }
.gbo-sheet-scroll { position: relative; flex: 1 1 auto; min-height: 0; overflow: auto; outline: none; user-select: none; -webkit-user-select: none; }
.gbo-sheet-table { table-layout: fixed; border-collapse: separate; border-spacing: 0; font-size: 13px; color: var(--color-text-primary); }
.gbo-sheet-table :is(td, th) {
  box-sizing: border-box; height: var(--gbo-sheet-row); padding: 0 8px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
  text-align: left; font-weight: 400; line-height: calc(var(--gbo-sheet-row) - 1px); vertical-align: middle;
  border-bottom: 1px solid var(--color-sheet-grid); border-right: 1px solid var(--color-sheet-grid); background: var(--color-bg-elevated);
}
.gbo-sheet-table thead :is(td, th) { position: sticky; top: 0; z-index: 2; background: var(--color-sheet-head); font-weight: 500; }
.gbo-sheet-table .gbo-sheet-num { position: sticky; left: 0; z-index: 1; padding: 0 6px; text-align: right; color: var(--color-text-tertiary); background: var(--color-sheet-head); font-variant-numeric: tabular-nums; }
.gbo-sheet-table thead .gbo-sheet-num { z-index: 3; }
.gbo-sheet-table .gbo-sheet-num.is-on { color: var(--color-text-primary); }
.gbo-sheet-cell { cursor: cell; }
.gbo-sheet-table .gbo-sheet-cell.is-sel { background: color-mix(in srgb, var(--color-sheet-focus) 10%, var(--color-bg-elevated)); }
.gbo-sheet-table thead .gbo-sheet-cell.is-sel { background: color-mix(in srgb, var(--color-sheet-focus) 12%, var(--color-sheet-head)); }
.gbo-sheet-table .gbo-sheet-cell.is-focus { box-shadow: var(--color-sheet-focus) 0 0 0 2px inset; }
.gbo-sheet-spacer td { padding: 0; border: 0; background: none; height: auto; }
.gbo-sheet-tabs { flex: none; display: flex; gap: 4px; padding: 6px 12px; overflow-x: auto; border-top: 0.5px solid var(--color-border-tertiary); background: var(--color-sheet-head); }
.gbo-sheet-tab {
  flex: none; height: 26px; padding: 0 12px; border: 0; border-radius: var(--radius-full); background: transparent; color: var(--color-text-secondary);
  font: inherit; font-size: 12px; cursor: pointer; white-space: nowrap;
}
.gbo-sheet-tab:hover { background: var(--color-bg-hover); color: var(--color-text-primary); }
.gbo-sheet-tab.is-active { background: var(--color-bg-elevated); box-shadow: var(--color-border-secondary) 0 0 0 0.5px inset; color: var(--color-text-primary); font-weight: 500; }
/* Fenced code blocks (ui/CodeBlock.tsx): the bubble's grey block with a
   header strip (language left, Copy pill right) so the pill never covers
   text; long lines wrap instead of running off the bubble; full height up
   to 60 lines, longer ones folded to 40 with a "Show more" text button. */
.md > * + .gbo-code, .md > .gbo-code + * { margin-top: 10px; }
.gbo-code { position: relative; min-width: 0; background: var(--color-code-block); border-radius: 12px; overflow: hidden; box-shadow: var(--color-border-tertiary) 0 0 0 1px inset; }
.gbo-code-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 6px 0 14px; min-height: 28px; }
.gbo-code-lang { color: var(--color-text-secondary); font-size: 12px; line-height: 22px; text-transform: lowercase; }
.md .gbo-code pre { margin: 0; padding: 4px 14px 12px; background: var(--color-code-block); color: var(--color-text-primary); white-space: pre-wrap; overflow-wrap: anywhere; word-break: normal; overflow-x: hidden; }
.md .gbo-code pre code { background: none; padding: 0; border-radius: 0; font-size: inherit; white-space: inherit; }
.md .gbo-code pre.is-folded { max-height: calc(var(--gbo-code-lines) * 20px + 16px); overflow-y: hidden; }
.gbo-code-copy {
  flex: none; height: 22px; padding: 0 10px; border: 0; border-radius: var(--radius-full);
  background: var(--color-bubble-agent-flat); box-shadow: var(--color-border-secondary) 0 0 0 0.5px inset; color: var(--color-text-secondary);
  font-family: inherit; font-size: 12px; line-height: 22px; letter-spacing: 0.12px; cursor: pointer;
}
.gbo-code-copy:hover { color: var(--color-text-primary); background: var(--color-bg-secondary-hover); }
.gbo-code-more { display: block; margin: 4px 0 0; padding: 2px 0; border: 0; background: none; color: var(--color-text-secondary); font: inherit; font-size: 13px; line-height: 18px; cursor: pointer; }
.gbo-code-more:hover { color: var(--color-text-primary); text-decoration: underline; }

/* Thought and tool rows (when shown): the reference's collapsed steps. */
.gbo-think, .gbo-tools-wrap { margin: -4px 0 0; }
.gbo-think > summary, .gbo-tools > summary {
  list-style: none; display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; margin-left: 4px; border-radius: var(--radius-full);
  font-size: 12px; line-height: 16px; letter-spacing: 0.12px; font-weight: 400; color: var(--color-text-tertiary); cursor: pointer; user-select: none;
}
.gbo-tools > summary { max-width: calc(100% - 4px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gbo-think > summary:hover, .gbo-tools > summary:hover { background: var(--color-bg-hover); color: var(--color-text-secondary); }
.gbo-think > summary svg, .gbo-tools > summary svg { order: 1; width: 10px; height: 10px; opacity: 0.66; transform: rotate(90deg); transition: transform 160ms var(--ease-out); }
.gbo-think[open] > summary svg, .gbo-tools[open] > summary svg { transform: rotate(-90deg); }
.gbo-think-body {
  margin: 6px 0 4px 12px; padding: 0 0 0 12px; border-left: 1px solid var(--color-border-tertiary);
  font-size: 13px; line-height: 18px; letter-spacing: 0.195px; color: var(--color-text-secondary); white-space: pre-wrap;
}
.gbo-tools ul {
  list-style: none; margin: 6px 0 4px 12px; padding: 0 0 0 12px; border-left: 1px solid var(--color-border-tertiary);
  display: flex; flex-direction: column; gap: 6px;
}
.gbo-tools li { display: flex; align-items: baseline; gap: 6px; font-size: 13px; line-height: 18px; letter-spacing: 0.195px; color: var(--color-text-primary); }
.gbo-tools li .gbo-tool-mark { width: 12px; flex: none; text-align: center; color: var(--color-success); }
.gbo-tools li.is-error .gbo-tool-mark { color: var(--color-danger); }
.gbo-tools li.is-running .gbo-tool-mark { color: var(--color-warn); }
.gbo-tool-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gbo-tool-dur { flex: none; font-size: 12px; color: var(--color-text-tertiary); }
.gbo-activity { display: flex; align-items: center; gap: 8px; padding: 2px 4px; font-size: 14px; line-height: 20px; letter-spacing: 0.14px; }
.gbo-plain { white-space: pre-wrap; }
.gbo-activity .gbo-shimmer, .gbo-tools-wrap .gbo-shimmer {
  color: transparent; background: linear-gradient(90deg, var(--color-text-tertiary) 0%, var(--color-text-tertiary) 35%, var(--color-text-primary) 50%, var(--color-text-tertiary) 65%, var(--color-text-tertiary) 100%);
  background-size: 250% 100%; -webkit-background-clip: text; background-clip: text; animation: shimmer 1.4s linear infinite;
}
.activity-line__mark .gbo-avatar { width: 20px; height: 20px; }

/* A turn's "Worked for" row (core/turnWork.js): one quiet line, the tool
   rows open right below it; .is-in-fold groups draw only their list. */
.gbo-work-fold { margin: -4px 0 0; }
.gbo-work-fold-btn {
  display: inline-flex; align-items: center; gap: 4px; max-width: calc(100% - 4px); padding: 2px 8px; margin-left: 4px; border: 0; border-radius: var(--radius-full);
  background: none; font: inherit; font-size: 12px; line-height: 16px; letter-spacing: 0.12px; color: var(--color-text-tertiary); cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.gbo-work-fold-btn:hover { background: var(--color-bg-hover); color: var(--color-text-secondary); }
.gbo-work-fold-btn svg { width: 10px; height: 10px; opacity: 0.66; transform: rotate(90deg); transition: transform 160ms var(--ease-out); }
.gbo-work-fold-btn.is-open svg { transform: rotate(-90deg); }
.gbo-work-fold .gbo-shimmer, .gbo-helper .gbo-shimmer {
  color: transparent; background: linear-gradient(90deg, var(--color-text-tertiary) 0%, var(--color-text-tertiary) 35%, var(--color-text-primary) 50%, var(--color-text-tertiary) 65%, var(--color-text-tertiary) 100%);
  background-size: 250% 100%; -webkit-background-clip: text; background-clip: text; animation: shimmer 1.4s linear infinite;
}
/* Hidden-instruction warnings (core/outputRisk.js): a small red mark on the
   tool row, and a chip beside the fold line so it shows while rows are closed. */
.gbo-risk-badge {
  flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 16px; height: 16px; padding: 0 4px; border-radius: var(--radius-full);
  font-size: 10px; line-height: 16px; color: var(--color-danger-text); background: var(--color-danger-bg); cursor: help;
}
.gbo-risk-chip {
  display: inline-flex; align-items: center; flex: none; margin-left: 4px; padding: 0 6px; height: 16px; border-radius: var(--radius-full); white-space: nowrap;
  font-size: 11px; line-height: 16px; color: var(--color-danger-text); background: var(--color-danger-bg); cursor: help;
}
.gbo-work-fold { display: flex; align-items: center; min-width: 0; }
.gbo-work-fold .gbo-work-fold-btn { min-width: 0; }
.gbo-tools-wrap.is-in-fold { margin: 0; }
.gbo-tools.is-open-list ul { margin-top: 2px; }

/* Helper cards: a delegated child or a message to another bot. Compact, in
   the card idiom; the status dot is the only colour. */
.gbo-helper {
  max-width: min(100%, 520px); padding: 8px 10px; border-radius: 12px; background: var(--color-bg-subtle);
  box-shadow: var(--color-border-tertiary) 0 0 0 0.5px inset; display: flex; flex-direction: column; gap: 6px; min-width: 0;
}
.gbo-helper-head { display: flex; align-items: center; gap: 8px; min-width: 0; }
.gbo-helper-avatar { flex: none; width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; color: var(--color-text-secondary); }
.gbo-helper-avatar > svg { width: 16px; height: 16px; }
.gbo-helper-avatar .gbo-avatar { width: 24px; height: 24px; }
.gbo-helper-titles { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
.gbo-helper-name { font-size: 13px; line-height: 18px; font-weight: 600; color: var(--color-text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gbo-helper-task { font-size: 12px; line-height: 16px; color: var(--color-text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gbo-helper-status { flex: none; display: inline-flex; align-items: center; gap: 6px; font-size: 12px; line-height: 16px; color: var(--color-text-tertiary); }
.gbo-helper-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--color-text-tertiary); }
.gbo-helper.is-working .gbo-helper-dot { background: var(--color-warn); }
.gbo-helper.is-done .gbo-helper-dot { background: var(--color-success); }
.gbo-helper.is-failed .gbo-helper-dot { background: var(--color-danger); }
.gbo-helper-time { font-variant-numeric: tabular-nums; }
.gbo-helper-stop { flex: none; height: 24px; padding: 0 10px; font-size: 12px; }
.gbo-helper-detail > summary {
  list-style: none; display: inline-flex; align-items: center; gap: 4px; padding: 0 2px; font-size: 12px; line-height: 16px; color: var(--color-text-tertiary); cursor: pointer; user-select: none;
}
.gbo-helper-detail > summary::-webkit-details-marker { display: none; }
.gbo-helper-detail > summary:hover { color: var(--color-text-secondary); }
.gbo-helper-detail > summary svg { order: 1; width: 10px; height: 10px; opacity: 0.66; transform: rotate(90deg); transition: transform 160ms var(--ease-out); }
.gbo-helper-detail[open] > summary svg { transform: rotate(-90deg); }
.gbo-helper-answer {
  margin: 6px 0 2px; padding: 0 0 0 10px; border-left: 1px solid var(--color-border-tertiary); max-height: 240px; overflow: auto;
  font-size: 13px; line-height: 19px; color: var(--color-text-secondary); white-space: pre-wrap; overflow-wrap: anywhere;
}
.gbo-turn-files .gbo-files { margin-top: 0; }

/* Approval card (the reference's card) and the override's other cards
   (questions, group chats) in its question-card idiom. */
.card__body code {
  display: block; max-height: 144px; overflow: auto; padding: 8px 12px; border-radius: var(--radius-sm); background: var(--color-bg-subtle);
  font-family: var(--font-mono-stack); font-size: 13px; line-height: 20px; color: var(--color-text-secondary); white-space: pre-wrap; overflow-wrap: anywhere;
}
.card__actions { flex-wrap: wrap; }
.card__actions .btn { flex: 1 1 auto; }
.card__outcome.is-ok { color: var(--color-success-text); }
.gbo-card {
  align-self: flex-start; width: 560px; max-width: 100%; display: flex; flex-direction: column; gap: 10px;
  padding: 14px 16px; border: 0; border-radius: var(--radius-card); background: var(--color-bg-pane); box-shadow: var(--shadow-card);
}
.gbo-card.is-question { box-shadow: var(--color-border-tertiary) 0 0 0 1px inset; }
.gbo-card-title { font-size: 15px; font-weight: 600; line-height: 22px; letter-spacing: 0.15px; color: var(--color-text-primary); }
.gbo-card-desc { font-size: 14px; line-height: 20px; letter-spacing: 0.14px; color: var(--color-text-tertiary); }
.gbo-card-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.gbo-connect-url-blocked { flex-basis: 100%; overflow-wrap: anywhere; }
.gbo-card-error { font-size: 13px; line-height: 18px; color: var(--color-danger-text); }
.gbo-q legend { font-size: 15px; font-weight: 600; line-height: 22px; }
.gbo-choice {
  padding: 8px 12px; border: 0; border-radius: 12px; background: var(--color-bg-tertiary); box-shadow: var(--color-border-tertiary) 0 0 0 0.5px inset;
  font-size: 14px; line-height: 20px; color: var(--color-text-primary);
}
.gbo-choice:hover { background: var(--color-bg-secondary-hover); }
.gbo-choice.is-on { background: var(--color-primary); color: var(--color-on-primary); }
.gbo-command { border: 0; border-radius: 12px; background: var(--color-bg-subtle); }
/* The choice card (a clarify question): the bot bubble's flat fill, a bold
   question, lettered rows. Settled: the chosen row marked, the rest faded. */
.gbo-ask {
  align-self: flex-start; width: 310px; max-width: 100%; display: flex; flex-direction: column; gap: 6px;
  padding: 14px 8px 6px; border-radius: 18px; background: var(--color-bubble-agent-flat); color: var(--color-text-primary);
}
.gbo-ask-q { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.gbo-ask-q + .gbo-ask-q { margin-top: 4px; }
.gbo-ask-title { padding: 0 8px 4px; font-size: 15px; font-weight: 600; line-height: 22px; letter-spacing: 0.15px; overflow-wrap: anywhere; }
.gbo-ask-rows { display: flex; flex-direction: column; gap: 2px; }
.gbo-ask-row {
  display: flex; align-items: center; gap: 12px; width: 100%; min-height: 38px; padding: 5px 8px; border: 0; border-radius: 12px;
  background: transparent; color: var(--color-text-primary); font: inherit; font-size: 15px; line-height: 22px; letter-spacing: 0.15px; text-align: left; cursor: pointer;
  transition: background-color 120ms var(--ease-out);
}
.gbo-ask-row:hover:not(:disabled) { background: var(--color-row-selected); }
.gbo-ask-row:focus-visible { outline: 0; box-shadow: var(--color-border-secondary) 0 0 0 2px inset; }
.gbo-ask-row:disabled { cursor: default; }
.gbo-ask-key {
  display: inline-flex; align-items: center; justify-content: center; flex: none; width: 22px; height: 22px; border-radius: 6px;
  box-shadow: var(--color-border-secondary) 0 0 0 1px inset; color: var(--color-text-tertiary); font-size: 12px; font-weight: 500; line-height: 16px;
}
.gbo-ask-label { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.gbo-ask-tag { flex: none; font-size: 12px; line-height: 16px; color: var(--color-text-tertiary); }
.gbo-ask-check { display: inline-flex; flex: none; color: var(--color-text-primary); }
.gbo-ask-check svg { width: 16px; height: 16px; }
.gbo-ask-row.is-on .gbo-ask-key { background: var(--color-text-primary); color: var(--color-bubble-agent-flat); box-shadow: none; }
.gbo-ask.is-settled .gbo-ask-row:not(.is-on) { opacity: 0.45; }
.gbo-ask.is-busy .gbo-ask-row { cursor: progress; }
.gbo-ask-row.is-typed { cursor: default; }
.gbo-ask-hint, .gbo-ask-note { padding: 0 8px; font-size: 13px; line-height: 18px; color: var(--color-text-tertiary); }
.gbo-ask-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 0 2px 0 8px; }
.gbo-ask-actions .gbo-pill-btn.is-primary { margin-right: auto; }
.gbo-ask-actions .gbo-pill-btn { height: 30px; }
.gbo-ask-skip {
  padding: 2px 6px; border: 0; border-radius: 8px; background: transparent; color: var(--color-text-quaternary);
  font: inherit; font-size: 12px; line-height: 16px; cursor: pointer;
}
.gbo-ask-skip:hover:not(:disabled) { color: var(--color-text-primary); }
.gbo-ask-skip:disabled { opacity: 0.5; cursor: default; }
.gbo-ask .gbo-card-error { padding: 0 8px 4px; }
/* Several questions: one page at a time (Grok Bot). Every page sits in the
   same grid cell so the card keeps the tallest page's height; only the
   current one shows. A pick is the letter badge in blue, nothing else. */
.gbo-ask-pages { display: grid; }
.gbo-ask-pages > .gbo-ask-q { grid-area: 1 / 1; margin-top: 0; }
.gbo-ask-pages > .gbo-ask-q.is-ghost { visibility: hidden; }
.gbo-ask.is-paged .gbo-ask-row.is-on .gbo-ask-key { background: #3b82f6; color: #fff; box-shadow: none; }
.gbo-ask-actions.is-paged { padding: 6px 2px 4px 8px; }
.gbo-ask-actions.is-paged .gbo-pill-btn { height: 34px; padding: 6px 14px; box-shadow: none; }
.gbo-ask-actions.is-paged .gbo-pill-btn.is-primary { margin-right: 0; }
.gbo-ask-dots { display: flex; align-items: center; gap: 6px; margin-right: auto; }
.gbo-ask-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--color-border-secondary); }
.gbo-ask-dot.is-current { background: var(--color-text-tertiary); }
/* Live ::card and ::preview directives in the open chat. A card sits in the
   choice card's shell (flat fill, radius, padding, type sizes), roomy: at
   least about 300px, at most a bubble's width. The title is the bold
   heading, a one-line body the question under it, the actions the same
   lettered rows; a quiet chip only for running, done and error. */
.gbo-directive { display: flex; flex-direction: column; align-self: stretch; width: 100%; max-width: 560px; margin: 4px 0; box-sizing: border-box; }
.gbo-dcard {
  align-self: flex-start; width: fit-content; min-width: min(300px, calc(100vw - 48px)); max-width: 100%; box-sizing: border-box;
  display: flex; flex-direction: column; gap: 6px; padding: 14px 8px 8px; border-radius: 18px;
  background: var(--color-bubble-agent-flat); color: var(--color-text-primary);
}
.gbo-dcard.is-loading { width: 300px; min-height: 84px; opacity: 0.6; }
/* A directive still streaming: the loading card's shell with one quiet
   skeleton line, never the raw "::card{…" text. */
.gbo-dcard.is-pending { justify-content: center; padding: 14px 16px; }
.gbo-dcard-skeleton { display: block; width: 60%; height: 10px; border-radius: 999px; background: var(--color-text-tertiary); opacity: 0.35; animation: breathe 1.4s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .gbo-dcard-skeleton { animation: none; } }
.gbo-dcard-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 0 8px; }
.gbo-dcard-title { font-size: 15px; font-weight: 600; line-height: 22px; letter-spacing: 0.15px; overflow-wrap: anywhere; text-transform: none; }
.gbo-dcard.is-unavailable .gbo-dcard-title { padding: 0 8px; text-transform: capitalize; }
.gbo-dcard-status {
  flex: none; display: inline-flex; align-items: center; gap: 5px; margin-top: 3px;
  font-size: 12px; line-height: 16px; color: var(--color-text-tertiary);
}
.gbo-dcard-status.is-done { color: var(--color-success-text); }
.gbo-dcard-status.is-error { color: var(--color-danger-text); }
.gbo-dcard-spin {
  width: 10px; height: 10px; border-radius: 999px; border: 1.5px solid currentColor; border-right-color: transparent;
  box-sizing: border-box; animation: gbo-spin 1.1s linear infinite;
}
@media (prefers-reduced-motion: reduce) { .gbo-dcard-spin { animation: none; } }
.gbo-dcard-text {
  margin: 0; padding: 0 8px; white-space: pre-wrap; font-size: 14px; line-height: 20px; letter-spacing: 0.14px;
  color: var(--color-text-secondary); overflow-wrap: anywhere;
}
.gbo-dcard-text.is-lead { margin-top: -4px; padding-bottom: 4px; font-size: var(--text-message, 15px); line-height: 22px; letter-spacing: 0.15px; color: var(--color-text-primary); }
.gbo-dcard-text.is-email { color: var(--color-text-primary); }
.gbo-dcard-kv {
  display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 12px; margin: 0; padding: 0 8px;
  font-size: 14px; line-height: 20px; letter-spacing: 0.14px;
}
.gbo-dcard-kv dt { color: var(--color-text-tertiary); }
.gbo-dcard-kv dd { margin: 0; overflow-wrap: anywhere; }
.gbo-dcard-rows { margin-top: 2px; }
.gbo-dcard-rows.is-settled .gbo-ask-row:not(.is-on) { opacity: 0.45; }
.gbo-ask-row.is-danger .gbo-ask-label { color: var(--color-danger-text); }
.gbo-dcard-note { padding: 0 8px 4px; font-size: 13px; line-height: 18px; color: var(--color-text-tertiary); }
.gbo-dcard .gbo-card-error { padding: 0 8px 4px; }
.gbo-preview { width: 100%; border-radius: 14px; overflow: hidden; }
.gbo-preview.is-loading { height: 120px; background: var(--color-bubble-agent-flat); opacity: 0.6; }
.gbo-preview-frame { display: block; width: 100%; border: 0; background: transparent; }
.gbo-preview-row {
  display: flex; align-items: baseline; gap: 10px; padding: 10px 14px; border-radius: 14px;
  background: var(--color-bubble-agent-flat); font-size: 14px; line-height: 20px;
}
.gbo-preview-name { font-weight: 500; overflow-wrap: anywhere; }
.gbo-preview-why { color: var(--color-text-tertiary); font-size: 13px; }
/* A page's message waits here until the user sends or dismisses it. */
.gbo-preview-wrap { display: flex; flex-direction: column; gap: 6px; width: 100%; }
.gbo-preview-ask {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; padding: 8px 10px 8px 14px;
  border-radius: 14px; background: var(--color-bubble-agent-flat); font-size: 14px; line-height: 20px;
}
.gbo-preview-ask-text { display: flex; flex-direction: column; gap: 2px; flex: 1 1 220px; min-width: 0; }
.gbo-preview-ask-lead { font-size: 12px; line-height: 16px; color: var(--color-text-tertiary); }
.gbo-preview-ask-prompt { white-space: pre-wrap; overflow-wrap: anywhere; color: var(--color-text-primary); }
.gbo-preview-ask-actions { display: flex; gap: 8px; flex: none; }
.gbo-preview-ask-actions .gbo-pill-btn { height: 30px; }
/* A /btw side answer: dashed, apart from the chat, never in its history. */
.gbo-aside {
  display: flex; flex-direction: column; gap: 8px; max-width: 100%; padding: 10px 14px 12px;
  border: 1px dashed var(--color-border-secondary, var(--color-border-tertiary)); border-radius: 14px;
  font-size: 14px; line-height: 20px;
}
.gbo-aside-head { display: flex; align-items: center; gap: 8px; min-width: 0; }
.gbo-aside-title { font-weight: 600; font-family: var(--font-mono, ui-monospace, monospace); font-size: 13px; }
.gbo-aside-sub { flex: 1 1 auto; min-width: 0; color: var(--color-text-tertiary); font-size: 12px; }
.gbo-aside-close { flex: none; width: 24px; height: 24px; }
.gbo-aside-question { color: var(--color-text-secondary); white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; }
.gbo-aside-rule { height: 1px; background: var(--color-border-tertiary); }
.gbo-aside-text { white-space: pre-wrap; overflow-wrap: anywhere; color: var(--color-text-primary); user-select: text; }
.gbo-aside-note { font-size: 11.5px; line-height: 16px; color: var(--color-text-tertiary); }
/* After a widget's Send: what was sent, and how the page is getting on. */
.gbo-preview-sent {
  display: flex; align-items: baseline; gap: 12px; min-width: 0; padding: 0 14px;
  font-size: 12px; line-height: 16px; color: var(--color-text-tertiary);
}
.gbo-preview-sent-words { flex: 1 1 auto; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.gbo-preview-sent-state { flex: none; white-space: nowrap; }
.gbo-preview-sent-state.is-updating { animation: gbo-preview-sent-pulse 1.4s ease-in-out infinite; }
.gbo-preview-sent-state.is-waiting { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.gbo-preview-sent-dismiss { flex: none; }
@keyframes gbo-preview-sent-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }
@media (prefers-reduced-motion: reduce) { .gbo-preview-sent-state.is-updating { animation: none; } }
.gbo-preview-wrap > .gbo-card-error { padding: 0 14px; }
/* A card row whose message differs from its label shows the message too. */
.gbo-ask-label.is-stacked { display: flex; flex-direction: column; }
.gbo-ask-send {
  display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
  font-size: 12px; line-height: 16px; color: var(--color-text-tertiary);
}

/* Buttons the override keeps: in the reference's .btn--sm idiom. */
.gbo-pill-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 6px 12px;
  border: 0; border-radius: var(--radius-full); background: var(--color-bg-tertiary); box-shadow: var(--color-border-secondary) 0 0 0 0.5px inset;
  color: var(--color-ink); font-size: 14px; line-height: 20px; letter-spacing: 0.14px; white-space: nowrap; cursor: pointer;
  transition: background-color 120ms var(--ease-out);
}
.gbo-pill-btn:hover:not(:disabled) { background: var(--color-bg-secondary-hover); }
.gbo-pill-btn:disabled { opacity: 0.5; cursor: default; }
.gbo-pill-btn.is-primary { background: var(--color-primary); color: var(--color-bg-chrome); box-shadow: none; }
.gbo-pill-btn.is-primary:hover:not(:disabled) { background: var(--color-bg-primary-hover); }
.gbo-pill-btn.is-primary:disabled { background: var(--color-bg-primary-disabled); color: var(--color-text-quaternary); opacity: 1; }
.gbo-msg-meta .gbo-pill-btn { height: 24px; padding: 2px 10px; font-size: 12px; line-height: 16px; }
.gbo-icon-btn {
  display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; flex: none;
  border: 0; border-radius: 6px; background: transparent; color: var(--color-icon-secondary); cursor: pointer;
}
.gbo-icon-btn:hover:not(:disabled) { background: var(--color-bg-hover); color: var(--color-text-primary); }
.gbo-icon-btn:disabled { opacity: 0.4; cursor: default; }
.gbo-icon-btn svg { width: 16px; height: 16px; }
.btn:disabled { cursor: default; }
.gbo-link-btn { color: var(--color-text-secondary); text-decoration: underline; text-underline-offset: 2px; }
.gbo-link-btn:hover:not(:disabled) { color: var(--color-text-primary); }

/* Opening, empty and error states. */
.gbo-center { flex: 1 1 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 40px 24px; text-align: center; }
.gbo-center h2 { margin: 12px 0 0; font-size: 17px; font-weight: 500; line-height: 24px; letter-spacing: 0.17px; color: var(--color-text-primary); }
.gbo-center p { margin: 0; max-width: 380px; font-size: 14px; line-height: 20px; color: var(--color-text-secondary); }
.gbo-center .gbo-card-actions { justify-content: center; margin-top: 6px; }
.empty-chat .gbo-avatar { margin-bottom: 0; }

/* ── composer ───────────────────────────────────────────────────────── */
.composer-area { z-index: 2; }
.composer.has-chips { flex-wrap: wrap; }
.gbo-composer-chips { flex: 1 0 100%; display: flex; flex-wrap: wrap; gap: 4px; padding: 10px 2px 0; }
.composer__btn:disabled, .composer__cta:disabled { opacity: 0.45; cursor: default; }
.composer__btn.is-recording { color: var(--color-danger); background: var(--color-danger-bg); }
.composer__btn.is-recording > svg { opacity: 1; }
.composer__input:disabled { cursor: default; }
/* A long prompt (the choice card's "Type your answer…") stays on one line. */
.composer__input::placeholder { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gbo-composer-note {
  max-width: 960px; margin: 8px auto 0; display: flex; align-items: center; justify-content: center; gap: 8px;
  font-size: 13px; line-height: 18px; color: var(--color-text-secondary);
}
.gbo-composer-note.gbo-msg-failed { padding: 6px 12px; border-radius: 12px; background: var(--color-danger-bg); color: var(--color-danger-text); justify-content: space-between; }
.gbo-composer-note button { border: 0; background: transparent; padding: 4px 6px; border-radius: 6px; color: inherit; font-size: 13px; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
.gbo-composer-note button:hover { background: var(--color-bg-hover); }
/* Command and @mention completions: the reference's menu. */
.gbo-popover {
  position: absolute; left: 16px; right: 16px; bottom: calc(100% - 10px); z-index: 5; max-width: 960px; max-height: 280px; margin: 0 auto; overflow: auto;
  padding: 4px; border-radius: 12px; background: var(--color-bg-pane); border: 0.5px solid var(--color-border-secondary); box-shadow: var(--shadow-popover);
}
.gbo-popover-row { display: flex; align-items: center; gap: 12px; min-height: 30px; padding: 4px 10px; border: 0; border-radius: 6px; font-size: 13px; line-height: 18px; }
.gbo-popover-row.is-active, .gbo-popover-row:hover { background: var(--color-bg-hover); }
.gbo-popover-main { font-size: 13px; font-weight: 500; }
.gbo-popover-meta { font-size: 12px; color: var(--color-text-tertiary); }

/* ── profile panel ──────────────────────────────────────────────────── */
.details.gbo-panel-dock { display: flex; flex-direction: row; }
.details__scroll.gbo-oscroll { flex: 1 1 0; min-width: 0; }
.details__top { -webkit-app-region: drag; }
.details__top > * { -webkit-app-region: no-drag; }
.gbo-drawer .details__top { height: 60px; }
.details__identity .gbo-panel-sub {
  max-width: 100%; margin-top: -12px; padding: 0 10px; text-align: center; overflow-wrap: anywhere;
  font-size: 13px; line-height: 18px; letter-spacing: 0.195px; color: var(--color-text-secondary);
}
.details__identity .gbo-panel-sub + .gbo-panel-sub { margin-top: -14px; }
.gbo-label-actions { display: flex; align-items: center; gap: 2px; }
.section-label .icon-btn--plain { width: 22px; height: 22px; }
.section-label .icon-btn--plain svg { width: 14px; height: 14px; }
.panel-row { border: 0; background: transparent; color: inherit; font: inherit; }
.panel-row__glyph > svg, .panel-row__icon > svg { width: 16px; height: 16px; opacity: 0.56; }
.panel-row__icon > svg { opacity: 0.52; }
.panel-row--link > svg:last-child { width: 12px; height: 12px; flex: none; opacity: 0.56; }
.panel-row--link > .panel-row__title { flex: 1 1 0; min-width: 0; }
.gbo-status-dot { width: 8px; height: 8px; flex: none; border-radius: 50%; background: var(--color-text-quaternary); }
/* The Computer card (Grok Bot's): title and status left, a 64x40 pt
   thumbnail right. The z's sit inside the thumbnail's top-right corner; a
   still fills it; awake with no still yet shows a quiet screen glyph. */
.gbo-computer-card { padding-right: 6px; }
.gbo-computer-card .panel-row__text { gap: 1px; }
.gbo-computer-thumb .computer-thumb__z1 { left: auto; right: 12px; top: 6px; }
.gbo-computer-thumb .computer-thumb__z2 { left: auto; right: 7px; top: 2px; }
.gbo-computer-thumb.is-glyph { color: var(--color-text-tertiary); }
.gbo-computer-thumb.is-glyph svg { width: 18px; height: 18px; opacity: 0.7; }
.gbo-computer-thumb.has-shot { box-shadow: var(--color-border-tertiary) 0 0 0 0.5px; }
.gbo-computer-thumb.has-shot img { display: block; }
/* The sleeping face follows the theme: a soft ink disc, eyes in the pane's colour. */
.gbo-computer-thumb .computer-thumb__face { background: color-mix(in srgb, var(--color-ink) 30%, transparent); }
.gbo-computer-thumb .computer-thumb__face i { background: var(--color-bg-pane); }
.gbo-status-dot.is-on { background: var(--color-success); }
/* A job: the row opens its details; run, edit and delete float over its
   right side on hover or focus; the switch is the reference's toggle. */
.panel-row--routine { position: relative; height: auto; min-height: 48px; }
.panel-row--routine .panel-row__text { padding: 0; border: 0; background: transparent; color: inherit; text-align: left; cursor: pointer; }
.panel-row--routine .gbo-job-error { color: var(--color-danger-text); }
.gbo-job-actions {
  position: absolute; right: 46px; top: 50%; transform: translateY(-50%); display: flex; gap: 2px; padding: 2px;
  border-radius: var(--radius-full); background: var(--color-bg-pane); box-shadow: var(--shadow-pill);
  opacity: 0; pointer-events: none; transition: opacity 120ms var(--ease-out);
}
.gbo-job:hover .gbo-job-actions, .gbo-job:focus-within .gbo-job-actions { opacity: 1; pointer-events: auto; }
.gbo-job-actions .icon-btn--plain { width: 24px; height: 24px; }
.gbo-job-actions .icon-btn--plain svg { width: 14px; height: 14px; }
.toggle { border: 0; cursor: pointer; }
.toggle:disabled { opacity: 0.5; cursor: default; }
.panel-empty { overflow-wrap: anywhere; }
.gbo-slack-card.is-status { height: auto; min-height: 48px; }
.gbo-slack-card .gbo-slack-card-sub.is-error { color: var(--color-danger-text); }
.gbo-slack-card .gbo-slack-card-sub.is-warn { color: var(--color-warn-text); }
/* Batch 43 sections (Triggers, Permissions, Memory; ui/InsightSection.tsx):
   a section label that opens in place with a quiet count; detail only when
   open; rows in the job idiom (hover actions, the reference's toggle).
   Everything wraps or ellipsises at the narrow panel width. */
.gbo-insight-label { gap: 6px; }
.gbo-insight-toggle {
  display: inline-flex; align-items: center; gap: 6px; min-width: 0; padding: 0; border: 0; background: none;
  font: inherit; color: inherit; letter-spacing: inherit; cursor: pointer;
}
.gbo-insight-toggle:hover { color: var(--color-text-primary); }
.gbo-insight-toggle svg { width: 12px; height: 12px; opacity: 0.56; transition: transform 160ms var(--ease-out); }
.gbo-insight.is-open .gbo-insight-toggle svg { transform: rotate(180deg); }
.gbo-insight-count {
  min-width: 18px; height: 18px; padding: 0 6px; border-radius: var(--radius-full); background: var(--color-bg-tertiary);
  font-size: 11px; line-height: 18px; text-align: center; color: var(--color-text-secondary);
}
.gbo-insight-count.is-new { background: var(--bot-action, var(--color-primary)); color: #FFFFFF; }
.gbo-insight-body { gap: 2px; min-width: 0; }
.gbo-insight-row { position: relative; height: auto; min-height: 40px; align-items: flex-start; }
.gbo-insight-row .panel-row__icon { margin-top: 1px; }
.gbo-insight-row .panel-row__sub { white-space: normal; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.gbo-insight-row > .toggle { margin-top: 2px; }
.gbo-insight-row:hover .gbo-job-actions, .gbo-insight-row:focus-within .gbo-job-actions { opacity: 1; pointer-events: auto; }
.gbo-insight-row .gbo-job-actions { top: 6px; transform: none; }
.gbo-insight-row:not(:has(> .toggle)) .gbo-job-actions { right: 6px; }
.gbo-insight-unreachable { color: var(--color-text-secondary); }
.gbo-insight-needs, .gbo-insight-secret {
  display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 8px; border-radius: 8px;
  font-size: 13px; line-height: 18px; color: var(--color-text-secondary); overflow-wrap: anywhere;
}
.gbo-insight-secret { background: var(--color-bg-subtle); box-shadow: var(--color-border-tertiary) 0 0 0 0.5px inset; }
.gbo-insight-secret-title { color: var(--color-ink); }
.gbo-insight-kv { display: flex; align-items: center; gap: 6px; width: 100%; min-width: 0; }
.gbo-insight-k { flex: none; width: 44px; color: var(--color-text-tertiary); font-size: 12px; }
.gbo-insight-v {
  flex: 1 1 0; min-width: 0; padding: 2px 6px; border-radius: 6px; background: var(--color-code-block);
  font-family: var(--font-mono-stack); font-size: 12px; line-height: 18px; color: var(--color-ink);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; user-select: all;
}
.gbo-insight-note { padding: 6px 8px; font-size: 12px; line-height: 16px; color: var(--color-text-secondary); overflow-wrap: anywhere; }
.gbo-insight-form { display: flex; flex-direction: column; gap: 10px; padding: 8px; min-width: 0; }
.gbo-insight-form .gbo-input, .gbo-insight-form .gbo-select, .gbo-insight-form .gbo-textarea { font-size: 13px; padding: 6px 10px; }
.gbo-insight-form-actions { display: flex; justify-content: flex-end; gap: 6px; }
.gbo-copy-btn svg { width: 14px; height: 14px; }
/* Permissions: two short lists, each with its own add row. */
.gbo-perm-list { display: flex; flex-direction: column; gap: 2px; padding: 4px 0; min-width: 0; }
.gbo-perm-list + .gbo-perm-list { border-top: 0.5px solid var(--color-border-tertiary); margin-top: 4px; padding-top: 8px; }
.gbo-perm-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 0 4px 0 8px; min-height: 22px; }
.gbo-perm-title { font-size: 13px; line-height: 18px; color: var(--color-ink); }
.gbo-perm-hint { padding: 0 8px 2px; font-size: 12px; line-height: 16px; color: var(--color-text-tertiary); }
.gbo-perm-row { min-height: 32px; align-items: center; }
.gbo-perm-row .gbo-perm-label { white-space: normal; overflow-wrap: anywhere; }
.gbo-perm-row .gbo-job-actions { top: 50%; transform: translateY(-50%); }
.gbo-perm-preview { font-size: 12px; line-height: 16px; color: var(--color-text-secondary); overflow-wrap: anywhere; }
.gbo-perm-preview.is-hermes { color: var(--color-ink); }
/* Memory: plain sentences, a small NEW tag, the learned skills under them. */
.gbo-memory-row { min-height: 32px; }
.gbo-memory-edit.is-orphan .gbo-memory-orphan { padding: 0 0 4px; color: var(--color-ink); }
.gbo-memory-text { display: block; font-size: 13px; line-height: 18px; color: var(--color-ink); white-space: normal; overflow-wrap: anywhere; }
.gbo-memory-new {
  display: inline-block; margin-right: 6px; padding: 0 5px; border-radius: 4px; vertical-align: 1px;
  font-size: 10px; line-height: 14px; font-weight: 600; letter-spacing: 0.4px; color: #FFFFFF; background: var(--bot-action, var(--color-primary));
}
.gbo-memory-row .gbo-job-actions { top: 4px; transform: none; right: 6px; }
.gbo-memory-skill-text {
  margin: 2px 8px 6px; padding: 8px 10px; max-height: 220px; overflow: auto; border-radius: 8px; background: var(--color-bg-subtle);
  font-family: var(--font-mono-stack); font-size: 12px; line-height: 18px; color: var(--color-text-secondary); white-space: pre-wrap; overflow-wrap: anywhere;
}
.gbo-memory-skill .gbo-link-btn { padding: 0 6px; font-size: 12px; }
/* The Model card: one setting row, the model name and a chevron on the right. */
.gbo-model-row { height: 36px; padding: 6px 8px; gap: 12px; cursor: pointer; }
.gbo-model-row:hover { background: var(--color-bg-hover); }
.gbo-model-row > .panel-row__title { flex: none; }
.gbo-model-value { display: inline-flex; align-items: center; gap: 4px; min-width: 0; color: var(--color-text-secondary); }
.gbo-model-name { min-width: 0; font-size: 13px; line-height: 18px; letter-spacing: 0.195px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gbo-model-value > svg { width: 12px; height: 12px; flex: none; opacity: 0.66; }
.gbo-approvals-row { height: 36px; padding: 6px 4px 6px 8px; gap: 12px; }
.gbo-approvals-row > .panel-row__title { flex: none; }
.gbo-approvals-row > .gbo-select { width: auto; min-width: 0; max-width: 60%; height: 26px; padding-top: 2px; padding-bottom: 2px; font-size: 13px; }
.gbo-approvals-hint { padding: 0 8px 8px; font-size: 12px; line-height: 16px; color: var(--color-text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gbo-meter-bar { background: var(--color-bg-tertiary); }
.gbo-meter-bar > span { background: var(--gbo-action, var(--color-primary)); }
.gbo-drawer { background: var(--color-bg-chrome); }
.gbo-drawer .details__body, .gbo-drawer .details__scroll { width: 100%; }
`

export const ADAPT_CSS = refCss(ADAPT_SRC)
