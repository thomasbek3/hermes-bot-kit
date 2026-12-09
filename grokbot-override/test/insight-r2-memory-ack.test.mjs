// Review round 2, P2: saving an edit suppressed unrelated NEW memories. The
// edit acknowledged every fingerprint the following reload brought that was
// not on screen before, so an entry the bot learned meanwhile lost its NEW
// mark. Only the edited entry's resulting fingerprint (Hermes's
// sha256(entry.strip())[:12]) is acknowledged now. Real section in jsdom.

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

/** Hermes's own digest (agent/learning_graph.py memory_fingerprint). */
const fp = text => createHash('sha256').update(text.trim()).digest('hex').slice(0, 12)
const graphOf = texts => ({
  nodes: texts.map((text, i) => ({ id: `memory:memory:${i}:${fp(text)}`, label: text, kind: 'memory', memorySource: 'memory' })),
  memory: texts.map(text => ({ source: 'memory', title: text, body: text, fingerprint: fp(text) }))
})

async function load(t) {
  const { bundlePreview } = await import('../dev/bundle.mjs')
  const file = await bundlePreview('dev/insight-entry.tsx')
  t.after(() => rmSync(dirname(file), { recursive: true, force: true }))
  return import(pathToFileURL(file).href)
}

test('core: memoryFingerprint matches Hermes\'s digest of the stripped text', { skip }, async t => {
  const m = await load(t)
  assert.equal(await m.memoryApi.memoryFingerprint('  Deploys go out on Thursdays \n'), fp('Deploys go out on Thursdays'))
})

test('saving an edit keeps NEW on an unrelated entry the same reload brought; the edit itself is not NEW', { skip }, async t => {
  const { JSDOM } = await import('jsdom')
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
  const w = dom.window
  const set = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true })
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Text', 'Event', 'MouseEvent', 'MutationObserver', 'getComputedStyle']) {
    set(key, key === 'getComputedStyle' ? w.getComputedStyle.bind(w) : w[key])
  }
  set('IS_REACT_ACT_ENVIRONMENT', false)
  t.after(() => dom.window.close())
  const m = await load(t)
  const React = (await import('react')).default
  const { createRoot } = await import('react-dom/client')
  const store = new Map()
  m.app.ctx = { storage: { get: (k, f) => (store.has(k) ? store.get(k) : f), set: (k, v) => store.set(k, v) } }
  m.insightApi.resetInsight()
  m.setSectionOpen('memory', false)

  let texts = ['Deploys go out on Fridays', 'Prefers metric units']
  window.hermesDesktop = {
    api: async request => {
      if (request.path === '/api/memory') return { active: '' }
      if (request.method === 'PUT') {
        texts = texts.map(x => (x === 'Deploys go out on Fridays' ? request.body.content : x))
        // Meanwhile the bot learned something unrelated.
        texts = [...texts, 'Uses the staging cluster']
        return { ok: true }
      }
      return graphOf(texts)
    }
  }
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  root.render(React.createElement(m.MemorySection, { bot: BOT }))
  t.after(() => (root.unmount(), container.remove()))
  await settle()
  container.querySelector('.gbo-insight-toggle').dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  await settle()
  const newTexts = () => [...container.querySelectorAll('.gbo-memory-row.is-new .gbo-memory-text')].map(el => el.textContent.replace(/^NEW/, ''))
  assert.deepEqual(newTexts(), [], 'first look: nothing NEW')

  await m.insightApi.editMemoryEntry(BOT, `memory:memory:0:${fp('Deploys go out on Fridays')}`, 'Deploys go out on Thursdays')
  await settle()
  assert.match(container.textContent, /Thursdays/)
  assert.deepEqual(newTexts(), ['Uses the staging cluster'], 'the unrelated entry stays NEW; your edit is not')
  const seen = m.insightApi.memorySeen(BOT)
  assert.ok(seen.includes(fp('Deploys go out on Thursdays')), 'the edited entry is acknowledged')
})
