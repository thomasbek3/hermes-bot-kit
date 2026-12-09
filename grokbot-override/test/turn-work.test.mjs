// Rakazo-style typed blocks in the Bot Chat (core/turnWork.js):
// - one "Worked for 2m 14s · 6 steps" row per turn with tool steps (hidden
//   work rows open in place under it; the key survives a re-read);
// - helper cards for delegate_task children (live from subagent.* frames,
//   stored from the tool result) and bot-to-bot messages, with Stop through
//   subagent.interrupt while a live child runs;
// - file cards for files a finished turn wrote, minus ones a MEDIA: line sends.

import assert from 'node:assert/strict'
import { existsSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

import { applyEvent, initialChatState } from '../src/core/reducer.js'
import { createChatController } from '../src/core/session.js'
import { withWorkTimes } from '../src/core/workTime.js'
import { editedFiles, helperCards, peerMessage, withTurnWork, workFoldLabel } from '../src/core/turnWork.js'
import { BOT, gateway } from './harness.mjs'

const ready = existsSync(new URL('../node_modules/esbuild', import.meta.url)) && existsSync(new URL('../node_modules/react-dom', import.meta.url))
const skip = !ready && 'dev dependencies not installed'

const T0 = Date.UTC(2026, 11, 8, 9, 0, 0)
const tool = (id, extra = {}) => ({ id, name: 'terminal', label: 'Ran a command', status: 'done', ...extra })
const kinds = list => list.map(item => item.kind)

function turn({ user = 'u1', renderKey, tools = [tool('t1'), tool('t2')], reply = 'done', replyAt = T0 + 134_000 } = {}) {
  return [
    { kind: 'user', id: user, ...(renderKey ? { renderKey } : {}), text: 'go', at: T0 },
    { kind: 'assistant', id: `${user}-a0`, text: 'on it', reasoning: 'let me think', at: T0 + 1000 },
    ...(tools.length ? [{ kind: 'tools', id: `${user}-g`, at: T0 + 2000, tools }] : []),
    { kind: 'assistant', id: `${user}-a1`, text: reply, at: replyAt }
  ]
}

test('fold label: "Worked for 2m 14s · 6 steps", singular step, running and untimed forms', () => {
  assert.equal(workFoldLabel({ steps: 6, workedMs: 134_000 }), 'Worked for 2m 14s · 6 steps')
  assert.equal(workFoldLabel({ steps: 1, workedMs: 41_000 }), 'Worked for 41s · 1 step')
  assert.equal(workFoldLabel({ steps: 3, running: true, workedMs: 5000 }), 'Working · 3 steps')
  assert.equal(workFoldLabel({ steps: 2 }), 'Worked · 2 steps')
})

test('hidden work rows: ONE collapsed "Worked for" row per turn with tool steps, none for a turn without', () => {
  const items = withWorkTimes([...turn(), ...turn({ user: 'u2', tools: [] })])
  const out = withTurnWork(items, { keyPrefix: 'bot|chat' })
  const folds = out.filter(item => item.kind === 'work-fold')
  assert.equal(folds.length, 1, 'only the turn that called tools')
  assert.equal(folds[0].steps, 2)
  assert.equal(folds[0].open, false)
  assert.equal(workFoldLabel(folds[0]), 'Worked for 2m 14s · 2 steps')
  assert.ok(!out.some(item => item.kind === 'tools'), 'tool rows stay folded')
  assert.ok(!out.some(item => item.reasoning), 'thoughts stay folded')
  assert.deepEqual(kinds(out), ['user', 'assistant', 'work-fold', 'assistant', 'user', 'assistant', 'assistant'])
})

test('opening the row shows that turn\'s tool rows and thoughts in place; the key survives a re-read', () => {
  const live = withWorkTimes(turn({ user: 'local:1' }))
  const closed = withTurnWork(live, { keyPrefix: 'bot|chat' })
  const key = closed.find(item => item.kind === 'work-fold').foldKey
  const open = withTurnWork(live, { keyPrefix: 'bot|chat', open: new Set([key]) })
  assert.equal(open.find(item => item.kind === 'work-fold').open, true)
  const group = open.find(item => item.kind === 'tools')
  assert.ok(group && group.inFold, 'the tool rows show, without a second fold line')
  assert.equal(open.find(item => item.id === 'local:1-a0').reasoning, 'let me think')
  // The history re-read swaps in stored rows (other ids); the user row keeps
  // the live bubble's React identity (history.js carryKeys).
  const stored = withWorkTimes(turn({ user: 'h:41', renderKey: 'local:1' }))
  const reread = withTurnWork(stored, { keyPrefix: 'bot|chat', open: new Set([key]) })
  assert.equal(reread.find(item => item.kind === 'work-fold').foldKey, key)
  assert.ok(reread.some(item => item.kind === 'tools'), 'still open after the re-read')
})

test('"show work rows" on: every row as before, no fold row', () => {
  const items = withWorkTimes(turn())
  const out = withTurnWork(items, { showWork: true })
  assert.ok(!out.some(item => item.kind === 'work-fold'))
  assert.equal(out.find(item => item.kind === 'tools').inFold, undefined)
  assert.ok(out.some(item => item.reasoning))
})

test('a running turn reads "Working · N steps" and gets no file cards yet', () => {
  const items = turn({ tools: [tool('w', { name: 'write_file', args: JSON.stringify({ path: '/w/a.md' }) }), tool('t', { status: 'running' })] })
  const out = withTurnWork(items, { busy: true })
  const fold = out.find(item => item.kind === 'work-fold')
  assert.equal(fold.running, true)
  assert.equal(workFoldLabel(fold), 'Working · 2 steps')
  assert.ok(!out.some(item => item.kind === 'turn-files'))
})

test('a background-work line is folded with the work and shows when the row is open', () => {
  const items = [
    { kind: 'notice', id: 'n1', system: 'process_complete', text: 'Background task finished', at: T0 },
    { kind: 'tools', id: 'g1', at: T0 + 1000, tools: [tool('t1')] },
    { kind: 'assistant', id: 'a1', text: 'ok', at: T0 + 5000 }
  ]
  const closed = withTurnWork(items, {})
  assert.deepEqual(kinds(closed), ['work-fold', 'assistant'], 'the row sits where the work starts')
  const open = withTurnWork(items, { open: new Set([closed[0].foldKey]) })
  assert.deepEqual(kinds(open), ['work-fold', 'notice', 'tools', 'assistant'])
})

// ── helper cards ──────────────────────────────────────────────────────────

const delegate = (extra = {}) => tool('d1', { name: 'delegate_task', label: 'delegate task', args: JSON.stringify({ tasks: [{ goal: 'Find flights' }, { goal: 'Find hotels' }] }), ...extra })

test('delegate_task: one card per child, from the stored result after a reload, never folded', () => {
  const result = JSON.stringify({ results: [{ task_index: 0, status: 'completed', summary: 'KLM 10:40, €212', duration_seconds: 74 }, { task_index: 1, status: 'failed', summary: 'Site blocked', duration_seconds: 12 }] })
  const items = turn({ tools: [delegate({ result }), tool('t2')] })
  const out = withTurnWork(items, {})
  const cards = out.filter(item => item.kind === 'helper')
  assert.equal(cards.length, 2)
  assert.deepEqual(cards.map(c => [c.name, c.task, c.state, c.answer]), [
    ['Helper 1', 'Find flights', 'done', 'KLM 10:40, €212'],
    ['Helper 2', 'Find hotels', 'failed', 'Site blocked']
  ])
  assert.equal(cards[0].durationS, 74)
  assert.ok(!cards.some(card => card.stopId), 'nothing to stop')
  assert.equal(out.find(item => item.kind === 'work-fold').steps, 1, 'a call drawn as a card is not a folded step')
})

test('a turn whose only call is a helper gets its card and no "Worked for" row', () => {
  const out = withTurnWork(turn({ tools: [delegate()] }), {})
  assert.ok(!out.some(item => item.kind === 'work-fold'))
  assert.equal(out.filter(item => item.kind === 'helper').length, 2)
})

test('live: subagent.* frames give the card its status, elapsed time and Stop', () => {
  let chat = initialChatState(turn({ tools: [delegate({ status: 'running', startedAt: T0 + 2000 })] }))
  const frame = (type, payload, at) => (chat = applyEvent(chat, { type, payload }, at))
  frame('subagent.start', { goal: 'Find flights', task_index: 0, task_count: 2, subagent_id: 'sa-1' }, T0 + 3000)
  frame('subagent.tool', { goal: 'Find flights', task_index: 0, task_count: 2, subagent_id: 'sa-1', tool_name: 'web_search' }, T0 + 4000)
  frame('subagent.start', { goal: 'Find hotels', task_index: 1, task_count: 2, subagent_id: 'sa-2' }, T0 + 3000)
  frame('subagent.complete', { goal: 'Find hotels', task_index: 1, task_count: 2, subagent_id: 'sa-2', status: 'completed', summary: 'Hotel A', duration_seconds: 9 }, T0 + 12_000)
  assert.equal(chat.subagents['sa-1'].status, 'running')
  const [flights, hotels] = withTurnWork(chat.items, { busy: true, subagents: chat.subagents }).filter(item => item.kind === 'helper')
  assert.equal(flights.state, 'working')
  assert.equal(flights.stopId, 'sa-1', 'Stop goes to this child')
  assert.equal(flights.startedAt, T0 + 3000)
  assert.equal(hotels.state, 'done')
  assert.equal(hotels.answer, 'Hotel A')
  assert.equal(hotels.stopId, undefined)
})

test('Stop: subagent.interrupt for that child on the chat\'s live runtime', async () => {
  const gw = gateway({ 'subagent.interrupt': () => ({ found: true, subagent_id: 'sa-1' }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  assert.equal(await chat.stopHelper('sa-1'), true)
  assert.deepEqual(gw.calls.at(-1), { method: 'subagent.interrupt', params: { session_id: 'rt-1', subagent_id: 'sa-1' }, options: undefined })
  const gone = gateway({ 'subagent.interrupt': () => ({ found: false }) })
  const other = createChatController(BOT, gone.deps)
  await other.open()
  assert.equal(await other.stopHelper('sa-9'), false, 'not found: the card says so')
})

test('subagent frames reach the chat through the session and survive a history re-read', async () => {
  const gw = gateway()
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  gw.emit({ type: 'subagent.start', session_id: 'rt-1', payload: { goal: 'Check prices', task_index: 0, task_count: 1, subagent_id: 'sa-7' } })
  assert.equal(chat.get().chat.subagents['sa-7'].goal, 'Check prices')
  await chat.refresh()
  assert.equal(chat.get().chat.subagents['sa-7'].status, 'running')
})

test('bot-to-bot: the messaging protocol\'s terminal call becomes a "Message to" card', () => {
  const command = 'hermes -p travel chat --in ~ -c "Bot Chat" --create-if-missing -Q -q "Message from 🤖 scholar (@scholar): can you price Lisbon in May?"'
  const call = tool('p1', { args: JSON.stringify({ command, background: true, notify_on_complete: true }), result: '{"output": "Background process started", "session_id": "proc_1"}' })
  assert.deepEqual(peerMessage(call), { to: 'travel', text: 'can you price Lisbon in May?' })
  const [card] = helperCards(call)
  assert.equal(card.source, 'bot')
  assert.equal(card.name, 'travel')
  assert.equal(card.state, 'done')
  assert.equal(card.answer, '', 'a background send has no reply yet')
  assert.equal(card.stopId, undefined, 'Hermes has no per-call cancel for it')
  const foreground = tool('p2', { args: JSON.stringify({ command }), result: JSON.stringify({ output: 'May is €480 return.' }) })
  assert.equal(helperCards(foreground)[0].answer, 'May is €480 return.')
  assert.deepEqual(helperCards(tool('t', { args: JSON.stringify({ command: 'ls ~' }) })), [], 'an ordinary command is no card')
})

// ── files ─────────────────────────────────────────────────────────────────

test('files a finished turn wrote become file cards, minus ones a MEDIA: line already sends', () => {
  // Hermes v1.0.0 results (tools/file_tools.py): resolved_path / files_modified are absolute.
  const write = tool('w1', { name: 'write_file', args: JSON.stringify({ path: 'plan.md', content: 'x' }), result: JSON.stringify({ bytes_written: 1, resolved_path: '/work/plan.md', files_modified: ['/work/plan.md'] }) })
  const patch = tool('w2', { name: 'patch', args: JSON.stringify({ path: 'report.pdf', old_string: 'a', new_string: 'b' }), result: JSON.stringify({ success: true, files_modified: ['/work/report.pdf'], resolved_path: '/work/report.pdf' }) })
  const v4a = tool('w3', { name: 'patch', args: JSON.stringify({ mode: 'patch', patch: '*** Begin Patch\n*** Update File: a.py\n*** Add File: b.py\n*** Delete File: c.py\n*** End Patch' }), result: JSON.stringify({ success: true, files_modified: ['/work/a.py'], files_created: ['/work/b.py'], files_deleted: ['/work/c.py'] }) })
  const failed = tool('w4', { name: 'write_file', args: JSON.stringify({ path: '/work/nope.md' }), result: '{"error": "Permission denied"}' })
  const errored = tool('w5', { name: 'write_file', status: 'error', args: JSON.stringify({ path: '/work/bad.md' }) })
  assert.deepEqual(editedFiles(v4a), ['/work/a.py', '/work/b.py'])
  assert.deepEqual(editedFiles(failed), [])
  assert.deepEqual(editedFiles(errored), [])
  const items = turn({ tools: [write, patch, v4a, failed, errored], reply: 'Done.\nMEDIA:/work/report.pdf' })
  const out = withTurnWork(items, {})
  const files = out.filter(item => item.kind === 'turn-files')
  assert.equal(files.length, 1)
  assert.deepEqual(files[0].files.map(f => f.path), ['/work/plan.md', '/work/a.py', '/work/b.py'])
  assert.equal(out.at(-1).kind, 'turn-files', 'after the reply')
  assert.equal(files[0].files[0].name, 'plan.md')
})

// ── rendering ─────────────────────────────────────────────────────────────

test('render: the fold row, a helper card with Stop, and the edited-file card', { skip }, async t => {
  const { bundlePreview } = await import('../dev/bundle.mjs')
  const file = await bundlePreview()
  t.after(() => rmSync(dirname(file), { recursive: true, force: true }))
  const { renderItems } = await import(pathToFileURL(file).href)
  const html = renderItems([
    { kind: 'work-fold', id: 'fold:x', foldKey: 'x', steps: 6, workedMs: 134_000, open: false, running: false },
    { kind: 'helper', id: 'h1', source: 'subagent', name: 'Helper', task: 'Find flights', state: 'working', startedAt: Date.now() - 5000, stopId: 'sa-1', answer: '' },
    { kind: 'helper', id: 'h2', source: 'bot', name: 'travel', bot: 'travel', task: 'price Lisbon', state: 'done', answer: 'May is €480 return.' },
    { kind: 'turn-files', id: 'f1', files: [{ path: '/work/plan.md', kind: 'file', name: 'plan.md' }] }
  ])
  assert.match(html, /aria-expanded="false"[^>]*>.*Worked for 2m 14s · 6 steps/)
  assert.ok(html.includes('Find flights'))
  assert.match(html, /class="gbo-pill-btn gbo-helper-stop"[^>]*>Stop</)
  assert.ok(html.includes('Message to Travel'), 'the roster\'s display name')
  assert.ok(html.includes('May is €480 return.'), 'the reply sits behind its fold')
  assert.ok(html.includes('plan.md'))
})
