// Batch 43 item 6: Memory in the bot's profile panel, over its own
// connection through Hermes's learning API (the memory tool's own parser and
// lock): entries "about the work" / "about you" as plain sentences, NEW since
// the last look (fingerprints only in plugin storage), Keep / Edit / Forget,
// learned skills with View / Archive, and an external provider named.

import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

import {
  cleanSeenStore,
  deleteNodeRequest,
  editNodeRequest,
  fingerprintOf,
  learningGraphRequest,
  memoryFrom,
  memoryStatusRequest,
  newFingerprints,
  nodeDetailRequest,
  plainText,
  seenAfter
} from '../src/core/memory.js'
import { BOT } from './harness.mjs'

const ready = existsSync(new URL('../node_modules/esbuild', import.meta.url)) && existsSync(new URL('../node_modules/react-dom', import.meta.url))
const skip = !ready && 'dev dependencies not installed'
/** Hermes's digest of the edited text (agent/learning_graph.py memory_fingerprint). */
const EDITED = createHash('sha256').update('Deploys go out on Thursdays').digest('hex').slice(0, 12)
const SCOPE = { connectionId: 'home-server', profile: 'scholar' }

// The shape agent/learning_graph.py build_learning_graph returns.
const GRAPH = {
  nodes: [
    { id: 'memory:memory:0:aaaaaaaaaaaa', label: 'Deploys go out on Fridays', kind: 'memory', memorySource: 'memory', createdBy: 'memory' },
    { id: 'memory:profile:0:bbbbbbbbbbbb', label: 'Prefers short answers', kind: 'memory', memorySource: 'profile', createdBy: 'memory' },
    { id: 'weekly-report', label: 'weekly-report', kind: 'skill', createdBy: 'agent', state: 'active', useCount: 3 },
    { id: 'pdf-tools', label: 'pdf-tools', kind: 'skill', createdBy: null, state: 'active', useCount: 9 }
  ],
  memory: [
    { source: 'memory', title: 'Deploys go out on Fridays', body: '**Deploys** go out on Fridays\n- after 3pm', fingerprint: 'aaaaaaaaaaaa' },
    { source: 'profile', title: 'Prefers short answers', body: 'Prefers short answers', fingerprint: 'bbbbbbbbbbbb' }
  ]
}

test('requests: Hermes\'s learning API and memory status, on the bot\'s own scope', () => {
  assert.deepEqual(learningGraphRequest(SCOPE), { connectionId: 'home-server', profile: 'scholar', priority: 'foreground', path: '/api/learning/graph' })
  assert.equal(memoryStatusRequest(SCOPE).path, '/api/memory')
  assert.equal(nodeDetailRequest(SCOPE, 'memory:memory:0:aa').path, '/api/learning/node?id=memory%3Amemory%3A0%3Aaa')
  // api/skills.ts editLearningNode / deleteLearningNode.
  assert.deepEqual(editNodeRequest(SCOPE, 'x', 'new text').body, { content: 'new text', id: 'x' })
  assert.equal(editNodeRequest(SCOPE, 'x', 'y').method, 'PUT')
  assert.deepEqual(deleteNodeRequest(SCOPE, 'x'), { connectionId: 'home-server', profile: 'scholar', priority: 'foreground', path: '/api/learning/node', method: 'DELETE', body: { id: 'x' } })
})

test('entries as plain sentences per file; only skills the bot learned; a provider named', () => {
  const view = memoryFrom(GRAPH, { active: 'honcho', providers: [{ name: 'honcho' }] })
  assert.deepEqual(view.entries.map(e => [e.source, e.text, e.fingerprint]), [
    ['memory', 'Deploys go out on Fridays after 3pm', 'aaaaaaaaaaaa'],
    ['profile', 'Prefers short answers', 'bbbbbbbbbbbb']
  ])
  assert.deepEqual(view.skills.map(s => [s.name, s.by, s.uses]), [['weekly-report', 'agent', 3]], 'a used but installed skill is not "learned"')
  assert.equal(view.provider, 'honcho')
  assert.equal(view.providerLabel, 'Honcho')
  assert.equal(memoryFrom(GRAPH, { active: '' }).provider, '')
  assert.equal(fingerprintOf('memory:profile:3:abc123def456'), 'abc123def456')
  assert.equal(plainText('# Title\n**bold** `code`'), 'Title bold code')
})

test('NEW: nothing on the first look; after it, only entries that came since; storage holds digests only', () => {
  const entries = memoryFrom(GRAPH).entries
  assert.equal(newFingerprints(entries, null).size, 0, 'first look: nothing is NEW')
  const seen = seenAfter(entries, [])
  assert.deepEqual(seen, ['aaaaaaaaaaaa', 'bbbbbbbbbbbb'])
  const later = [...entries, { id: 'memory:memory:1:cccccccccccc', source: 'memory', fingerprint: 'cccccccccccc', text: 'x' }]
  assert.deepEqual([...newFingerprints(later, seen)], ['cccccccccccc'])
  assert.deepEqual(cleanSeenStore({ a: ['aaaaaaaaaaaa', 'Deploys go out on Fridays'], b: 'x' }), { a: ['aaaaaaaaaaaa'] }, 'never any text')
})

async function bundle(t) {
  const { bundlePreview } = await import('../dev/bundle.mjs')
  const file = await bundlePreview('dev/insight-entry.tsx')
  t.after(() => rmSync(dirname(file), { recursive: true, force: true }))
  return import(pathToFileURL(file).href)
}

function withStorage(m) {
  const store = new Map()
  m.app.ctx = { storage: { get: (k, f) => (store.has(k) ? store.get(k) : f), set: (k, v) => store.set(k, v) } }
  return store
}

test('actions: load, edit (the edited entry is not NEW to you) and forget, all on the bot\'s scope', { skip }, async t => {
  const m = await bundle(t)
  t.after(() => delete globalThis.window)
  const store = withStorage(m)
  let graph = GRAPH
  const calls = []
  globalThis.window = {
    hermesDesktop: {
      api: async request => {
        calls.push(request)
        if (request.path === '/api/memory') return { active: '', providers: [] }
        if (request.path.startsWith('/api/learning/node?')) return { ok: true, kind: 'memory', label: 'x', content: 'Deploys go out on Fridays' }
        if (request.method === 'PUT') {
          graph = { ...GRAPH, nodes: GRAPH.nodes.map(n => (n.id.startsWith('memory:memory') ? { ...n, id: `memory:memory:0:${EDITED}` } : n)), memory: GRAPH.memory.map(c => (c.source === 'memory' ? { ...c, body: 'Deploys go out on Thursdays', fingerprint: EDITED } : c)) }
          return { ok: true, message: 'edited' }
        }
        if (request.method === 'DELETE') return { ok: true, message: 'removed' }
        return graph
      }
    }
  }
  await m.insightApi.loadMemory(BOT)
  m.insightApi.setMemorySeen(BOT, ['aaaaaaaaaaaa', 'bbbbbbbbbbbb'])
  assert.equal(await m.insightApi.memoryNodeText(BOT, 'memory:memory:0:aaaaaaaaaaaa'), 'Deploys go out on Fridays')
  await m.insightApi.editMemoryEntry(BOT, 'memory:memory:0:aaaaaaaaaaaa', 'Deploys go out on Thursdays')
  assert.ok(m.insightApi.memorySeen(BOT).includes(EDITED), 'your own edit is not NEW to you')
  await m.insightApi.deleteMemoryNode(BOT, 'memory:profile:0:bbbbbbbbbbbb')
  assert.ok(calls.every(c => c.connectionId === 'home-server' && c.profile === 'scholar'))
  assert.deepEqual(calls.filter(c => c.method).map(c => `${c.method} ${c.path}`), ['PUT /api/learning/node', 'DELETE /api/learning/node'])
  const stored = JSON.stringify([...store.values()])
  assert.doesNotMatch(stored, /Deploys|Thursdays|Fridays/, 'no memory text in plugin storage')
})

test('render: closed shows the count and how many are new; open lists both files, NEW marks, skills', { skip }, async t => {
  const m = await bundle(t)
  withStorage(m)
  const data = memoryFrom(GRAPH, { active: '' })
  m.insightApi.setMemorySeen(BOT, ['bbbbbbbbbbbb'])
  const closed = m.renderSection('memory', BOT, { status: 'ready', data }, { open: false })
  assert.match(closed, /Memory<\/span><span class="gbo-insight-count">2 · 1 new</)
  const html = m.renderSection('memory', BOT, { status: 'ready', data })
  assert.match(html, /About the work/)
  assert.match(html, /About you/)
  assert.match(html, /gbo-memory-row is-new[\s\S]*?<span class="gbo-memory-new">NEW<\/span>Deploys go out on Fridays after 3pm/)
  assert.match(html, /aria-label="Keep \(clear NEW\)"/)
  assert.match(html, /aria-label="Forget this entry"/)
  assert.match(html, /Skills it learned/)
  assert.match(html, /weekly-report[\s\S]*Learned on its own · used 3 times/)
  assert.match(html, /aria-label="Archive weekly-report"/)
  const external = m.renderSection('memory', BOT, { status: 'ready', data: { ...data, provider: 'mem0', providerLabel: 'Mem0' } })
  assert.match(external, /This bot uses Mem0 for memory too; manage that there/)
  const down = m.renderSection('memory', BOT, { status: 'error', kind: 'no-route', detail: 'x' })
  assert.match(down, /Can’t reach this bot/)
  assert.doesNotMatch(down, /Fridays/)
})

test('the profile panel carries Memory under Permissions', { skip }, async t => {
  const { bundlePreview } = await import('../dev/bundle.mjs')
  const file = await bundlePreview()
  t.after(() => rmSync(dirname(file), { recursive: true, force: true }))
  const m = await import(pathToFileURL(file).href)
  const html = m.render({ panelOpen: true, busy: false })
  assert.ok(html.indexOf('gbo-insight is-memory') > html.indexOf('gbo-insight is-permissions'))
})
