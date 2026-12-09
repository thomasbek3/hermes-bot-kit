// Review round 1, P2: Memory's NEW marks stopped updating after the first
// look (computed once per bot, never again). Each opening and each reload
// now recomputes them against the stored record and includes what was newly
// loaded. Runs the real section in jsdom (dev bundle, fake SDK).

import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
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

const entry = (fingerprint, text) => ({
  node: { id: `memory:memory:0:${fingerprint}`, label: text, kind: 'memory', memorySource: 'memory' },
  card: { source: 'memory', title: text, body: text, fingerprint }
})
/** Hermes's own digest (agent/learning_graph.py memory_fingerprint). */
const hermesFingerprint = text => createHash('sha256').update(text.trim()).digest('hex').slice(0, 12)
const graphOf = list => ({ nodes: list.map(e => e.node), memory: list.map(e => e.card) })

async function setup(t) {
  const { JSDOM } = await import('jsdom')
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
  const w = dom.window
  const set = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true })
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Text', 'Event', 'MouseEvent', 'MutationObserver', 'getComputedStyle']) {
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

function mountMemory({ m, React, createRoot }) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  root.render(React.createElement(m.MemorySection, { bot: BOT }))
  return { container, unmount: () => (root.unmount(), container.remove()) }
}

const click = el => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
const newTexts = container => [...container.querySelectorAll('.gbo-memory-row.is-new .gbo-memory-text')].map(el => el.textContent.replace(/^NEW/, ''))

test('open, a new entry appears, reopen → it is NEW; a reload while open marks what it brought', { skip }, async t => {
  const e = await setup(t)
  e.m.insightApi.resetInsight()
  e.m.setSectionOpen('memory', false)
  let list = [entry('aaaaaaaaaaaa', 'Deploys go out on Fridays')]
  window.hermesDesktop = { api: async request => (request.path === '/api/memory' ? { active: '' } : graphOf(list)) }
  const view = mountMemory(e)
  t.after(view.unmount)
  await settle()
  const toggle = () => click(view.container.querySelector('.gbo-insight-toggle'))

  toggle() // first look: nothing is NEW, the record starts
  await settle()
  assert.deepEqual(newTexts(view.container), [])
  toggle() // close

  await settle()
  list = [...list, entry('cccccccccccc', 'Prefers metric units')]
  toggle() // reopen
  await settle()
  assert.deepEqual(newTexts(view.container), ['Prefers metric units'], 'what came since the last look is NEW')

  list = [...list, entry('dddddddddddd', 'Uses the staging cluster')]
  click(view.container.querySelector('button[aria-label="Reload memory"]'))
  await settle()
  assert.deepEqual(newTexts(view.container), ['Prefers metric units', 'Uses the staging cluster'], 'a reload adds what it newly loaded')

  toggle()
  await settle()
  toggle() // a later look: everything above was seen
  await settle()
  assert.deepEqual(newTexts(view.container), [])

  // Your own edit, with the section open, is never NEW to you.
  window.hermesDesktop.api = async request => {
    if (request.path === '/api/memory') return { active: '' }
    if (request.method === 'PUT') {
      list = list.map(item => (item.card.fingerprint === 'aaaaaaaaaaaa' ? entry(hermesFingerprint('Deploys go out on Thursdays'), 'Deploys go out on Thursdays') : item))
      return { ok: true }
    }
    return graphOf(list)
  }
  await e.m.insightApi.editMemoryEntry(BOT, 'memory:memory:0:aaaaaaaaaaaa', 'Deploys go out on Thursdays')
  await settle()
  assert.match(view.container.textContent, /Thursdays/)
  assert.deepEqual(newTexts(view.container), [])
})
