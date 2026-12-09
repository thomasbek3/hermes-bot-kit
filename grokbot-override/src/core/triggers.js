// Triggers (batch 43 item 8): a bot's webhook routes, in its profile panel.
// Ports the request shapes and the form's fields from Hermes Agent (MIT,
// (c) Nous Research), v1.0.0:
//
//   - getWebhooks / createWebhook / setWebhookEnabled / deleteWebhook
//     (GET /api/webhooks, POST /api/webhooks, PUT /api/webhooks/{name}/enabled
//     {enabled}, DELETE /api/webhooks/{name}), capability-scoped on the
//     profile and connection                    ← apps/desktop/src/api/messaging.ts:227-274
//   - the create body (comma lists split and trimmed, empty → omitted)
//                                               ← apps/desktop/src/app/webhooks/index.tsx:273-296
//   - DELIVER_OPTIONS / SIGNATURE_OPTIONS and their labels
//                                               ← app/webhooks/index.tsx:58-59, i18n/en.ts:2917-2938
//   - the server's rules: name `^[a-z0-9][a-z0-9_-]*$` after lowercasing and
//     spaces → hyphens; deliver_only needs a real target, not 'log'; the
//     platform must be enabled to create      ← hermes_cli/web_routers/ops.py:209-262
//   - the route summary (name, description, events, deliver, deliver_only,
//     prompt, script, skills, created_at, url, signature, secret_set,
//     enabled; the HMAC secret is redacted on read and returned once on
//     create)                                  ← ops.py:142-158, types/webhooks.ts
//
// Hermes keeps no "last fired" time on a route (the summary has only
// created_at), so the section shows when the route was made.
//
// Turning webhooks on: stock's enable route (ops.py enable_webhooks) writes
// `platforms.webhook.enabled` AND restarts the gateway (ops.py:179-194,
// _restart_gateway_after). The override never restarts a gateway, so its
// "Turn on" writes only the config key (PUT /api/config, the deep-merging
// save stock's Settings uses, hermes_cli/web_routers/config_env.py:177) and
// says the receiver starts with the bot’s gateway’s next start.

export const DELIVER_OPTIONS = Object.freeze(['log', 'telegram', 'discord', 'slack', 'email', 'github_comment'])
export const DELIVER_LABELS = Object.freeze({ log: 'Log', telegram: 'Telegram', discord: 'Discord', slack: 'Slack', email: 'Email', github_comment: 'GitHub comment' })
export const SIGNATURE_OPTIONS = Object.freeze(['generic', 'github', 'gitlab', 'linear'])
export const SIGNATURE_LABELS = Object.freeze({ generic: 'Generic (timestamped)', github: 'GitHub', gitlab: 'GitLab', linear: 'Linear' })
const SOURCE_NAMES = Object.freeze({ generic: 'Any service', github: 'GitHub', gitlab: 'GitLab', linear: 'Linear' })

const NAME_RE = /^[a-z0-9][a-z0-9_-]*$/

/** A request on the bot's REST scope (`{connectionId?, profile}`), the way
 *  stock's capabilityScoped builds it. */
function scoped(scope, request) {
  return { ...(scope?.connectionId ? { connectionId: scope.connectionId } : {}), profile: scope.profile, priority: 'foreground', ...request }
}

export const listTriggersRequest = scope => scoped(scope, { path: '/api/webhooks' })
export const toggleTriggerRequest = (scope, name, enabled) =>
  scoped(scope, { path: `/api/webhooks/${encodeURIComponent(name)}/enabled`, method: 'PUT', body: { enabled: Boolean(enabled) } })
export const deleteTriggerRequest = (scope, name) => scoped(scope, { path: `/api/webhooks/${encodeURIComponent(name)}`, method: 'DELETE' })
export const turnOnWebhooksRequest = scope =>
  scoped(scope, { path: '/api/config', method: 'PUT', body: { config: { platforms: { webhook: { enabled: true } } } } })

export function emptyTriggerForm() {
  return { name: '', description: '', prompt: '', events: '', skills: '', deliver: 'log', deliverOnly: false, signature: 'generic' }
}

/** The name as the server will store it. */
export function normalizeTriggerName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/ /g, '-')
}

const list = text =>
  String(text || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)

/** Hermes's POST /api/webhooks is an upsert (ops.py:209-262: the route is
 *  written under its normalised name whether or not one exists), so a name
 *  already taken would silently replace that route and its secret. The
 *  override refuses it; there is no replace flow. */
export function triggerExistsMessage(name) {
  return `A trigger named “${normalizeTriggerName(name)}” already exists. Pick another name.`
}

/** True when `name` normalises to a route already in `routes`. */
export function triggerNameTaken(routes, name) {
  const wanted = normalizeTriggerName(name)
  return Boolean(wanted) && (routes || []).some(route => normalizeTriggerName(route?.name) === wanted)
}

/** What stops a create before it is sent (the server's own rules, and a
 *  name already on the list `routes`), or ''. */
export function triggerFormProblem(form, routes = []) {
  const name = normalizeTriggerName(form?.name)
  if (!name) return 'Name required'
  if (!NAME_RE.test(name)) return 'Invalid name. Use lowercase alphanumeric with hyphens/underscores.'
  if (triggerNameTaken(routes, name)) return triggerExistsMessage(name)
  if (form?.deliverOnly && (form?.deliver || 'log') === 'log') return 'Direct delivery requires a real target (telegram, discord, …), not ‘log’.'
  if (!DELIVER_OPTIONS.includes(form?.deliver || 'log')) return 'Pick where it delivers'
  if (!SIGNATURE_OPTIONS.includes(form?.signature || 'generic')) return 'Pick a signature'
  return ''
}

/** The create body, exactly as stock's screen sends it. */
export function createTriggerBody(form) {
  const events = list(form?.events)
  const skills = list(form?.skills)
  const description = String(form?.description || '').trim()
  const prompt = String(form?.prompt || '').trim()
  return {
    deliver: form?.deliver || 'log',
    deliver_only: Boolean(form?.deliverOnly),
    description: description || undefined,
    events: events.length ? events : undefined,
    name: String(form?.name || '').trim(),
    prompt: prompt || undefined,
    signature: form?.signature || 'generic',
    skills: skills.length ? skills : undefined
  }
}

export const createTriggerRequest = (scope, form) => scoped(scope, { path: '/api/webhooks', method: 'POST', body: createTriggerBody(form) })

const oneLine = (text, max = 90) => {
  const line = String(text || '').replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

/** "GitHub · push, pull_request" / "Any service · every event". */
export function triggerSource(route) {
  const sig = String(route?.signature || '')
  const who = SOURCE_NAMES[sig] || (sig ? sig : 'Any service')
  const events = Array.isArray(route?.events) ? route.events.filter(Boolean) : []
  return `${who} · ${events.length ? events.join(', ') : 'every event'}`
}

/** What the route does when it fires, in a line. */
export function triggerRuns(route) {
  const deliver = String(route?.deliver || 'log')
  const to = DELIVER_LABELS[deliver] || deliver
  if (route?.deliver_only) return `Forwards the payload to ${to}`
  const skills = Array.isArray(route?.skills) ? route.skills.filter(Boolean) : []
  const what = route?.prompt ? `Runs: ${oneLine(route.prompt)}` : route?.script ? 'Runs its script' : skills.length ? `Runs with ${skills.join(', ')}` : 'Runs the bot on the event'
  return deliver === 'log' ? what : `${what} → ${to}`
}

/** "Made 9 Dec" from created_at, or ''. */
export function triggerMade(route, locale) {
  const at = route?.created_at ? new Date(route.created_at) : null
  if (!at || Number.isNaN(at.getTime())) return ''
  return `Made ${at.toLocaleDateString(locale, { day: 'numeric', month: 'short' })}`
}

/** The section's view of a GET /api/webhooks answer. */
export function triggersFrom(response) {
  const subs = Array.isArray(response?.subscriptions) ? response.subscriptions : []
  return {
    platformOn: Boolean(response?.enabled),
    baseUrl: String(response?.base_url || ''),
    routes: subs
      .filter(route => route && typeof route.name === 'string' && route.name)
      .map(route => ({
        name: route.name,
        description: String(route.description || ''),
        source: triggerSource(route),
        runs: triggerRuns(route),
        made: triggerMade(route),
        url: String(route.url || ''),
        enabled: route.enabled !== false,
        secretSet: Boolean(route.secret_set)
      }))
  }
}
