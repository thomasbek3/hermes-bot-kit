// Review round 2, P2: a reload could discard an unsaved memory edit. Rows
// were keyed by Hermes's positional id (`memory:<source>:<index>:<fp>`), so an
// entry added above the one being edited changed its key, React remounted the
// row and the typed text was gone. Rows are now keyed by source + fingerprint,
// the draft lives in the section, the save uses Hermes's CURRENT id, and a
// draft whose entry disappeared stays as "This memory changed or was removed"
// with Save as new / Discard. Runs the real section in jsdom (dev bundle).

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

const card = (fingerprint, text) => ({ fingerprint, text })
/** Hermes's graph for a list of entries: ids carry the CURRENT position. */
const graphOf = list => ({
  nodes: list.map((e, i) => ({ id: `memory:memory:${i}:${e.fingerprint}`, label: e.text, kind: 'memory', memorySource: 'memory' })),
  memory: list.map(e => ({ source: 'memory', title: e.text, body: e.text, fingerprint: e.fingerprint }))
})

async function setup(t) {
  const { JSDOM } = await import('jsdom')
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
  const w = dom.window
  const set = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true })
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLTextAreaElement', 'Element', 'Node', 'Text', 'Event', 'MouseEvent', 'MutationObserver', 'getComputedStyle']) {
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
  return { m, React, createRoot }
}

function mount({ m, React, createRoot }) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  root.render(React.createElement(m.MemorySection, { bot: BOT }))
  return { container, unmount: () => (root.unmount(), container.remove()) }
}

const click = el => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
function type(el, value) {
  Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(el, value)
  el.dispatchEvent(new window.Event('input', { bubbles: true }))
}
const submit = form => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))

/** A fake bot: its memory list, and every request it saw. */
function fakeBot(list) {
  const bot = { list, requests: [] }
  window.hermesDesktop = {
    api: async request => {
      bot.requests.push(request)
      if (request.path === '/api/memory') return { active: '' }
      if (String(request.path).startsWith('/api/learning/node?id=')) {
        const id = decodeURIComponent(request.path.split('id=')[1])
        const fp = id.split(':').pop()
        return { content: bot.list.find(e => e.fingerprint === fp)?.text ?? '' }
      }
      if (request.path === '/api/learning/node' && request.method === 'PUT') return { ok: true }
      return graphOf(bot.list)
    }
  }
  return bot
}

async function openAndEdit(view, text) {
  click(view.container.querySelector('.gbo-insight-toggle'))
  await settle()
  const row = [...view.container.querySelectorAll('.gbo-memory-row')].find(r => r.textContent.includes(text))
  click(row.querySelector('button[aria-label="Edit this entry"]'))
  await settle()
  return view.container.querySelector('textarea[aria-label="Edit memory entry"]')
}

test('a reload that shifts the entry keeps the open draft, and Save uses Hermes\'s current id', { skip }, async t => {
  const e = await setup(t)
  e.m.insightApi.resetInsight()
  e.m.setSectionOpen('memory', false)
  const bot = fakeBot([card('aaaaaaaaaaaa', 'Deploys go out on Fridays'), card('bbbbbbbbbbbb', 'Prefers metric units')])
  const view = mount(e)
  t.after(view.unmount)
  await settle()
  const area = await openAndEdit(view, 'metric')
  assert.ok(area, 'the edit form is open')
  type(area, 'Prefers metric units, except for cooking')
  await settle()

  // The bot learns something new meanwhile: it lands ABOVE the edited entry.
  bot.list = [card('cccccccccccc', 'Uses the staging cluster'), ...bot.list]
  click(view.container.querySelector('button[aria-label="Reload memory"]'))
  await settle()
  const kept = view.container.querySelector('textarea[aria-label="Edit memory entry"]')
  assert.ok(kept, 'the edit is still open after the reload')
  assert.equal(kept.value, 'Prefers metric units, except for cooking', 'what was typed survives')
  assert.equal(view.container.querySelector('.gbo-memory-orphan'), null, 'the entry is still there: not "changed or removed"')

  submit(kept.closest('form'))
  await settle()
  const put = bot.requests.find(r => r.method === 'PUT')
  assert.equal(put?.body?.id, 'memory:memory:2:bbbbbbbbbbbb', 'saved to the entry\'s current id, not the one it had when the edit began')
  assert.equal(put?.body?.content, 'Prefers metric units, except for cooking')
  assert.equal(view.container.querySelector('textarea'), null, 'the edit closes after the save')
})

test('the edited entry disappears on reload: the draft stays as "changed or removed"; Save as new goes to the composer, Discard drops it', { skip }, async t => {
  const e = await setup(t)
  e.m.insightApi.resetInsight()
  e.m.setSectionOpen('memory', false)
  const bot = fakeBot([card('aaaaaaaaaaaa', 'Deploys go out on Fridays'), card('bbbbbbbbbbbb', 'Prefers metric units')])
  const view = mount(e)
  t.after(view.unmount)
  await settle()
  const area = await openAndEdit(view, 'Fridays')
  type(area, 'Deploys go out on Thursdays')
  await settle()

  bot.list = bot.list.filter(x => x.fingerprint !== 'aaaaaaaaaaaa') // the bot rewrote or removed it
  click(view.container.querySelector('button[aria-label="Reload memory"]'))
  await settle()
  const orphan = view.container.querySelector('.gbo-memory-edit.is-orphan')
  assert.ok(orphan, 'the draft is still on screen')
  assert.match(orphan.textContent, /This memory changed or was removed/)
  assert.equal(orphan.querySelector('textarea').value, 'Deploys go out on Thursdays')

  const owner = e.m.draftOwnerKey(BOT)
  e.m.draftTexts.clear(owner)
  submit(orphan) // Save as new…
  await settle()
  assert.equal(e.m.draftTexts.get(owner), 'Please remember this: Deploys go out on Thursdays', 'handed to this bot\'s composer, unsent')
  assert.equal(bot.requests.filter(r => r.method === 'PUT' || r.method === 'DELETE').length, 0, 'no write to a stale id')
  assert.equal(view.container.querySelector('.is-orphan'), null)

  // Again, then Discard.
  const again = await (async () => {
    const row = view.container.querySelector('.gbo-memory-row')
    click(row.querySelector('button[aria-label="Edit this entry"]'))
    await settle()
    return view.container.querySelector('textarea[aria-label="Edit memory entry"]')
  })()
  type(again, 'Prefers imperial units')
  await settle()
  bot.list = []
  click(view.container.querySelector('button[aria-label="Reload memory"]'))
  await settle()
  const second = view.container.querySelector('.gbo-memory-edit.is-orphan')
  assert.ok(second)
  click([...second.querySelectorAll('button')].find(b => b.textContent === 'Discard'))
  await settle()
  assert.equal(view.container.querySelector('.is-orphan'), null, 'discarded')
  assert.match(view.container.textContent, /Nothing yet\./)
})
