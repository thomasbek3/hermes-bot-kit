// Batch 43 item 8: Triggers in the bot's profile panel. The request shapes
// mirror stock's api/messaging.ts (getWebhooks / createWebhook /
// setWebhookEnabled / deleteWebhook) and ride the bot's own REST scope;
// "Turn on" writes only the config key (never /api/webhooks/enable, which
// restarts the gateway); a bot that can't be reached shows that, never
// another machine's data; the secret is shown once.

import assert from 'node:assert/strict'
import { existsSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

import { reachLine, restDetail, restErrorKind, restStatus } from '../src/core/insight.js'
import {
  createTriggerBody,
  createTriggerRequest,
  deleteTriggerRequest,
  emptyTriggerForm,
  listTriggersRequest,
  toggleTriggerRequest,
  triggerFormProblem,
  triggersFrom,
  turnOnWebhooksRequest
} from '../src/core/triggers.js'
import { BOT } from './harness.mjs'

const ready = existsSync(new URL('../node_modules/esbuild', import.meta.url)) && existsSync(new URL('../node_modules/react-dom', import.meta.url))
const skip = !ready && 'dev dependencies not installed'

const SCOPE = { connectionId: 'home-server', profile: 'scholar' }
const ROUTE = {
  name: 'github-push',
  description: 'Push events',
  events: ['push', 'pull_request'],
  deliver: 'telegram',
  deliver_only: false,
  prompt: 'Summarise the push and tell me what changed',
  script: '',
  skills: [],
  created_at: '2026-12-01T10:00:00Z',
  url: 'http://localhost:8644/webhooks/github-push',
  signature: 'github',
  secret_set: true,
  enabled: true
}

test('request shapes are stock\'s, on the bot\'s own connection and profile', () => {
  assert.deepEqual(listTriggersRequest(SCOPE), { connectionId: 'home-server', profile: 'scholar', priority: 'foreground', path: '/api/webhooks' })
  assert.deepEqual(toggleTriggerRequest(SCOPE, 'a b', false), {
    connectionId: 'home-server',
    profile: 'scholar',
    priority: 'foreground',
    path: '/api/webhooks/a%20b/enabled',
    method: 'PUT',
    body: { enabled: false }
  })
  assert.deepEqual(deleteTriggerRequest(SCOPE, 'x'), { connectionId: 'home-server', profile: 'scholar', priority: 'foreground', path: '/api/webhooks/x', method: 'DELETE' })
  const create = createTriggerRequest(SCOPE, { ...emptyTriggerForm(), name: 'Deploy Hook', events: ' push , ,tag ', skills: '' })
  assert.equal(create.path, '/api/webhooks')
  assert.equal(create.method, 'POST')
  // app/webhooks/index.tsx:284-296: the same keys, empty lists and text omitted.
  assert.deepEqual(create.body, { deliver: 'log', deliver_only: false, description: undefined, events: ['push', 'tag'], name: 'Deploy Hook', prompt: undefined, signature: 'generic', skills: undefined })
  assert.equal(listTriggersRequest({ profile: 'default' }).connectionId, undefined, 'the active gateway: no connection id')
})

test('"Turn on" writes platforms.webhook.enabled only, never the restarting enable route', () => {
  const req = turnOnWebhooksRequest(SCOPE)
  assert.equal(req.path, '/api/config')
  assert.equal(req.method, 'PUT')
  assert.deepEqual(req.body, { config: { platforms: { webhook: { enabled: true } } } })
  assert.notEqual(req.path, '/api/webhooks/enable')
})

test('the form keeps the server\'s rules', () => {
  assert.equal(triggerFormProblem({ ...emptyTriggerForm() }), 'Name required')
  assert.match(triggerFormProblem({ ...emptyTriggerForm(), name: '-bad' }), /Invalid name/)
  assert.equal(triggerFormProblem({ ...emptyTriggerForm(), name: 'Good Name' }), '', 'spaces become hyphens server-side')
  assert.match(triggerFormProblem({ ...emptyTriggerForm(), name: 'x', deliverOnly: true }), /real target/)
  assert.equal(createTriggerBody({ ...emptyTriggerForm(), name: 'x', deliver: 'slack', deliverOnly: true }).deliver_only, true)
})

test('rows: name, source, what it runs, on/off and when it was made; never a secret', () => {
  const view = triggersFrom({ enabled: true, base_url: 'http://localhost:8644', subscriptions: [ROUTE, { ...ROUTE, name: 'raw', signature: 'generic', events: [], deliver_only: true, deliver: 'slack', enabled: false }] })
  assert.equal(view.platformOn, true)
  const [gh, raw] = view.routes
  assert.equal(gh.source, 'GitHub · push, pull_request')
  assert.equal(gh.runs, 'Runs: Summarise the push and tell me what changed → Telegram')
  assert.match(gh.made, /^Made /)
  assert.equal(raw.source, 'Any service · every event')
  assert.equal(raw.runs, 'Forwards the payload to Slack')
  assert.equal(raw.enabled, false)
  assert.ok(!JSON.stringify(view).includes('secret"'), 'no secret field is carried')
})

test('errors: route unknown, API missing, refused and down read apart', () => {
  assert.equal(restStatus(new Error('404: {"detail":"Not Found"}')), 404)
  assert.equal(restErrorKind(Object.assign(new Error('x'), { code: 'GBO_NO_ROUTE' })), 'no-route')
  assert.equal(restErrorKind(new Error('404: Not Found')), 'missing')
  assert.equal(restErrorKind(new Error('400: {"detail":"Webhook platform is not enabled."}')), 'refused')
  assert.equal(restDetail(new Error('400: {"detail":"Webhook platform is not enabled."}')), 'Webhook platform is not enabled.')
  assert.equal(restErrorKind(new Error('connect ECONNREFUSED 100.0.0.1:9119')), 'unreachable')
  assert.equal(restErrorKind(new Error('502: Bad Gateway')), 'unreachable')
  assert.match(reachLine('unreachable'), /Can’t reach this bot/)
})

async function bundle(t) {
  const { bundlePreview } = await import('../dev/bundle.mjs')
  const file = await bundlePreview('dev/insight-entry.tsx')
  t.after(() => rmSync(dirname(file), { recursive: true, force: true }))
  return import(pathToFileURL(file).href)
}

function fakeBridge(answer) {
  const calls = []
  globalThis.window = { hermesDesktop: { api: async request => (calls.push(request), answer(request)) } }
  return calls
}

test('actions: every call goes to the bot\'s own scope; an unknown route makes no call', { skip }, async t => {
  const m = await bundle(t)
  t.after(() => delete globalThis.window)
  const calls = fakeBridge(() => ({ enabled: true, base_url: 'http://localhost:8644', subscriptions: [ROUTE] }))
  await m.insightApi.loadTriggers(BOT)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].connectionId, 'home-server')
  assert.equal(calls[0].profile, 'scholar')
  const state = m.insightApi.insight.get()[m.insightApi.sectionKey('triggers', BOT)]
  assert.equal(state.status, 'ready')
  assert.equal(state.data.routes[0].name, 'github-push')

  const lost = { name: 'ghost', remoteSource: true } // its connection is not known yet
  await m.insightApi.loadTriggers(lost)
  assert.equal(calls.length, 1, 'no request for a bot whose route is not known')
  assert.equal(m.insightApi.insight.get()[m.insightApi.sectionKey('triggers', lost)].kind, 'no-route')
})

test('actions: Turn on writes the config key and notes that nothing was restarted', { skip }, async t => {
  const m = await bundle(t)
  t.after(() => delete globalThis.window)
  const calls = fakeBridge(request => (request.path === '/api/config' ? { ok: true } : { enabled: true, base_url: '', subscriptions: [] }))
  await m.insightApi.turnOnWebhooks(BOT)
  assert.deepEqual(calls.map(c => `${c.method || 'GET'} ${c.path}`), ['PUT /api/config', 'GET /api/webhooks'])
  assert.ok(!calls.some(c => c.path === '/api/webhooks/enable'))
  assert.match(m.insightApi.insight.get()[m.insightApi.sectionKey('triggers', BOT)].note, /not restarted/)
})

test('render: collapsed shows a count; open lists rows; missing and unreachable say so', { skip }, async t => {
  const m = await bundle(t)
  const data = triggersFrom({ enabled: true, subscriptions: [ROUTE] })
  const closed = m.renderSection('triggers', BOT, { status: 'ready', data }, { open: false })
  assert.match(closed, /Triggers<\/span><span class="gbo-insight-count">1</)
  assert.doesNotMatch(closed, /github-push/, 'detail only on expand')
  const open = m.renderSection('triggers', BOT, { status: 'ready', data })
  assert.match(open, /github-push/)
  assert.match(open, /GitHub · push, pull_request/)
  assert.match(open, /aria-label="Copy github-push’s URL"/)
  assert.match(open, /role="switch"[^>]*aria-checked="true"/)
  const missing = m.renderSection('triggers', BOT, { status: 'error', kind: 'missing', detail: 'Not Found' })
  assert.match(missing, /Manage in Hermes → Webhooks/)
  const down = m.renderSection('triggers', BOT, { status: 'error', kind: 'unreachable', detail: 'ECONNREFUSED' })
  assert.match(down, /Can’t reach this bot/)
  assert.doesNotMatch(down, /github-push/, 'never stale or other data')
  const off = m.renderSection('triggers', BOT, { status: 'ready', data: { ...data, platformOn: false, routes: [] } })
  assert.match(off, /Webhooks are off for this bot/)
  assert.match(off, />Turn on</)
  assert.doesNotMatch(off, /aria-label="New trigger"/, 'no create while the platform is off')
})

test('the profile panel carries Triggers right above Scheduled (Slack keeps its place under the jobs)', { skip }, async t => {
  const { bundlePreview } = await import('../dev/bundle.mjs')
  const file = await bundlePreview()
  t.after(() => rmSync(dirname(file), { recursive: true, force: true }))
  const m = await import(pathToFileURL(file).href)
  const html = m.render({ panelOpen: true, busy: false })
  const scheduled = html.indexOf('>Scheduled<')
  const triggers = html.indexOf('gbo-insight is-triggers')
  assert.ok(triggers > 0 && scheduled > triggers, 'Triggers sits right above Scheduled')
  assert.equal(html.slice(triggers, scheduled).match(/class="gbo-panel-section/g)?.length ?? 0, 1, 'nothing between them but Scheduled\'s own section')
})
