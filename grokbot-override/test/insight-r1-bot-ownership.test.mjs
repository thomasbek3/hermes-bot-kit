// Review round 1, P2: the profile panel's per-bot sections (Triggers,
// Permissions, Memory) must never carry one bot's state over to another.
// Each section subtree is keyed by rowKey(bot); every async answer and
// confirm checks its bot is still the one shown. Runs the real sections in
// jsdom (dev bundle, fake SDK) and switches the bot under them.

import assert from 'node:assert/strict'
import { existsSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

import { BOT } from './harness.mjs'

const ready =
  existsSync(new URL('../node_modules/esbuild', import.meta.url)) &&
  existsSync(new URL('../node_modules/react-dom', import.meta.url)) &&
  existsSync(new URL('../node_modules/jsdom', import.meta.url))
const skip = !ready && 'dev dependencies not installed'

const flush = () => new Promise(resolve => setImmediate(resolve))
const settle = async (n = 15) => {
  for (let i = 0; i < n; i += 1) await flush()
}

// A second bot on another machine; same skill id as the first.
const OTHER = {
  name: 'scout',
  connectionId: 'mini',
  connectionKind: 'ssh',
  remoteSource: true,
  sourceScoped: true,
  route: { connectionId: 'mini', mode: 'remote', profile: 'scout', targetProfile: 'scout' }
}
const who = request => (request.connectionId === 'mini' ? 'B' : 'A')

const graphFor = bot => ({
  nodes: [
    { id: `memory:memory:0:${bot === 'A' ? 'aaaaaaaaaaaa' : 'bbbbbbbbbbbb'}`, label: `${bot} fact`, kind: 'memory', memorySource: 'memory' },
    { id: 'notes', label: 'notes', kind: 'skill', createdBy: 'agent', state: 'active', useCount: 1 }
  ],
  memory: [{ source: 'memory', title: `${bot} fact`, body: `${bot} fact`, fingerprint: bot === 'A' ? 'aaaaaaaaaaaa' : 'bbbbbbbbbbbb' }]
})

let env = null
async function setup(t) {
  if (env) return env
  const { JSDOM } = await import('jsdom')
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
  const w = dom.window
  const set = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true })
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Element', 'Node', 'Text', 'Event', 'MouseEvent', 'MutationObserver', 'getComputedStyle']) {
    set(key, key === 'getComputedStyle' ? w.getComputedStyle.bind(w) : w[key])
  }
  set('IS_REACT_ACT_ENVIRONMENT', false)
  const { bundlePreview } = await import('../dev/bundle.mjs')
  const file = await bundlePreview('dev/insight-entry.tsx')
  const m = await import(pathToFileURL(file).href)
  const React = (await import('react')).default
  const { createRoot } = await import('react-dom/client')
  const store = new Map()
  m.app.ctx = { storage: { get: (k, f) => (store.has(k) ? store.get(k) : f), set: (k, v) => store.set(k, v) } }
  t.after(() => {
    rmSync(dirname(file), { recursive: true, force: true })
    dom.window.close()
  })
  env = { m, React, createRoot }
  return env
}

/** The REST bridge: `answer(request)` per test; every call recorded. */
function wire(answer) {
  const calls = []
  window.hermesDesktop = {
    api: async request => {
      calls.push({ ...request, bot: who(request) })
      return answer(request)
    }
  }
  return calls
}

function mount({ m, React, createRoot }, Section, bot) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const show = next => root.render(React.createElement(Section, { bot: next }))
  show(bot)
  return { container, show, unmount: () => (root.unmount(), container.remove()) }
}

const click = el => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
const buttonByText = (root, text) => [...root.querySelectorAll('button')].find(b => b.textContent.trim() === text)
function type(el, value) {
  const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
  el.dispatchEvent(new window.Event('input', { bubbles: true }))
}
function deferred() {
  let resolve
  const promise = new Promise(r => (resolve = r))
  return { promise, resolve }
}

test('Memory: a skill viewed on one bot never shows under another with the same skill id', { skip }, async t => {
  const e = await setup(t)
  e.m.insightApi.resetInsight()
  e.m.setSectionOpen('memory', true)
  const slowB = deferred()
  wire(request => {
    if (request.path === '/api/memory') return { active: '' }
    if (request.path.startsWith('/api/learning/node?')) return who(request) === 'A' ? { content: 'A private skill text' } : slowB.promise
    return graphFor(who(request))
  })
  const view = mount(e, e.m.MemorySection, BOT)
  t.after(view.unmount)
  await settle()
  click(buttonByText(view.container, 'View'))
  await settle()
  assert.match(view.container.textContent, /A private skill text/, 'shown under its own bot')
  view.show(OTHER)
  await settle()
  assert.doesNotMatch(view.container.textContent, /A private skill text/, 'not under the other bot')
  assert.match(view.container.textContent, /B fact/)
  // A View answer that arrives after a switch is dropped too.
  click(buttonByText(view.container, 'View'))
  view.show(BOT)
  slowB.resolve({ content: 'B private skill text' })
  await settle()
  assert.doesNotMatch(view.container.textContent, /B private skill text/)
})

test('Memory: an Archive confirm open across a switch never archives on the new bot', { skip }, async t => {
  const e = await setup(t)
  e.m.insightApi.resetInsight()
  e.m.setSectionOpen('memory', true)
  const calls = wire(request => {
    if (request.path === '/api/memory') return { active: '' }
    if (request.method === 'DELETE') return { ok: true }
    return graphFor(who(request))
  })
  // The other bot was looked at before, so its list is on hand at the switch.
  const view = mount(e, e.m.MemorySection, OTHER)
  t.after(view.unmount)
  await settle()
  view.show(BOT)
  await settle()
  click(view.container.querySelector('button[aria-label="Archive notes"]'))
  await settle()
  assert.ok(view.container.querySelector('[role="dialog"]'), 'the confirm is open for the first bot')
  view.show(OTHER)
  await settle()
  const dialog = view.container.querySelector('[role="dialog"]')
  if (dialog) click(buttonByText(dialog, 'Archive'))
  await settle()
  assert.equal(dialog, null, 'the confirm closed with its bot')
  assert.deepEqual(calls.filter(c => c.method === 'DELETE'), [], 'nothing archived anywhere')
})

test('Triggers: a webhook created on one bot shows its secret only there, never after a switch', { skip }, async t => {
  const e = await setup(t)
  e.m.insightApi.resetInsight()
  e.m.setSectionOpen('triggers', true)
  const post = deferred()
  const calls = wire(request => {
    if (request.method === 'POST') return post.promise
    return { enabled: true, base_url: 'http://h', subscriptions: [] }
  })
  const view = mount(e, e.m.TriggersSection, BOT)
  t.after(view.unmount)
  await settle()
  click(view.container.querySelector('button[aria-label="New trigger"]'))
  await settle()
  type(view.container.querySelector('input[placeholder="e.g. github-push"]'), 'deploy-hook')
  await settle()
  click(buttonByText(view.container, 'Create'))
  await settle()
  // Switch while the create is in flight; the answer (with A's secret) lands after.
  view.show(OTHER)
  await settle()
  post.resolve({ name: 'deploy-hook', secret: 'whsec-only-for-A', url: 'http://h/webhooks/deploy-hook' })
  await settle()
  assert.ok(calls.some(c => c.method === 'POST' && c.bot === 'A'), 'created on the bot it was asked for')
  assert.doesNotMatch(view.container.textContent, /whsec-only-for-A/, 'no secret under the other bot')
  assert.equal(view.container.querySelector('.gbo-insight-secret'), null)
  // Back on the first bot, the secret is not shown again either (shown once).
  view.show(BOT)
  await settle()
  assert.doesNotMatch(view.container.textContent, /whsec-only-for-A/)
})

test('Triggers: a Delete confirm open across a switch never deletes on the new bot', { skip }, async t => {
  const e = await setup(t)
  e.m.insightApi.resetInsight()
  e.m.setSectionOpen('triggers', true)
  const calls = wire(request => {
    if (request.method === 'DELETE') return { ok: true }
    return { enabled: true, base_url: 'http://h', subscriptions: [{ name: 'deploy-hook', enabled: true }] }
  })
  const view = mount(e, e.m.TriggersSection, BOT)
  t.after(view.unmount)
  await settle()
  click(view.container.querySelector('button[aria-label="Delete deploy-hook"]'))
  await settle()
  assert.ok(view.container.querySelector('[role="dialog"]'))
  view.show(OTHER)
  await settle()
  const dialog = view.container.querySelector('[role="dialog"]')
  if (dialog) click(buttonByText(dialog, 'Delete'))
  await settle()
  assert.equal(dialog, null)
  assert.deepEqual(calls.filter(c => c.method === 'DELETE'), [])
})
