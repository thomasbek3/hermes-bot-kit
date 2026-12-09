// Review round 1 on the Rakazo-look turn work (core/turnWork.js):
// 1. live child frames join helper cards by Hermes's identity fields
//    (`delegation_id`, `subagent_id`), never by a repeated goal alone;
// 2. edited-file cards take their paths from the tool RESULT;
// 3. delegate_task control calls (list/steer/stop) stay ordinary tool rows;
// 4. a continued child (same subagent_id, new run) shows its new run.

import assert from 'node:assert/strict'
import test from 'node:test'

import { applyEvent, initialChatState } from '../src/core/reducer.js'
import { createChatController } from '../src/core/session.js'
import { editedFiles, withTurnWork } from '../src/core/turnWork.js'
import { BOT, gateway } from './harness.mjs'

const T0 = Date.UTC(2026, 11, 8, 9, 0, 0)
const tool = (id, extra = {}) => ({ id, name: 'terminal', label: 'Ran a command', status: 'done', ...extra })
const delegateCall = (id, args, extra = {}) => tool(id, { name: 'delegate_task', label: 'delegate task', args: JSON.stringify(args), ...extra })

function turn(user, tools, at = T0) {
  return [
    { kind: 'user', id: user, text: 'go', at },
    { kind: 'tools', id: `${user}-g`, at: at + 1000, tools },
    { kind: 'assistant', id: `${user}-a`, text: 'ok', at: at + 2000 }
  ]
}

const helpers = (items, opts = {}) => withTurnWork(items, opts).filter(item => item.kind === 'helper')

function chatWith(items) {
  let chat = initialChatState(items)
  const frame = (type, payload, at) => (chat = applyEvent(chat, { type, payload }, at))
  return { frame, get: () => chat }
}

// ── 1. identity join ──────────────────────────────────────────────────────

test('a second task with the same goal: the older finished card keeps its result and gets no Stop', () => {
  const goal = 'Find flights'
  const older = delegateCall('d1', { tasks: [{ goal }] }, {
    startedAt: T0 + 1000,
    result: JSON.stringify({ results: [{ task_index: 0, subagent_id: 'sa-1', status: 'completed', summary: 'KLM 10:40', duration_seconds: 40 }], delegation_id: 'dlg-1' })
  })
  const newer = delegateCall('d2', { tasks: [{ goal }] }, {
    startedAt: T0 + 60_000,
    result: JSON.stringify({ status: 'dispatched', mode: 'background', count: 1, delegation_id: 'dlg-2', goals: [goal], subagent_ids: ['sa-2'] })
  })
  const chat = chatWith([...turn('u1', [older]), ...turn('u2', [newer], T0 + 59_000)])
  chat.frame('subagent.start', { goal, task_index: 0, task_count: 1, subagent_id: 'sa-2', delegation_id: 'dlg-2' }, T0 + 61_000)
  const [first, second] = helpers(chat.get().items, { busy: true, subagents: chat.get().subagents })
  assert.equal(first.state, 'done', 'the older card stays done')
  assert.equal(first.answer, 'KLM 10:40')
  assert.equal(first.stopId, undefined, 'no Stop for another delegation\'s child')
  assert.equal(second.state, 'working')
  assert.equal(second.stopId, 'sa-2')
})

test('a delegation id joins the child even before its subagent id is listed; another call\'s id never does', () => {
  const goal = 'Check prices'
  const call = (id, deleg) => delegateCall(id, { tasks: [{ goal }] }, { startedAt: T0, result: JSON.stringify({ status: 'dispatched', delegation_id: deleg, goals: [goal] }) })
  const chat = chatWith([...turn('u1', [call('d1', 'dlg-a')]), ...turn('u2', [call('d2', 'dlg-b')])])
  chat.frame('subagent.start', { goal, task_index: 0, task_count: 1, subagent_id: 'sa-9', delegation_id: 'dlg-b' }, T0 + 5000)
  const [a, b] = helpers(chat.get().items, { busy: true, subagents: chat.get().subagents })
  assert.equal(a.stopId, undefined)
  assert.notEqual(a.state, 'working', 'dlg-a\'s card does not take dlg-b\'s child')
  assert.equal(b.state, 'working')
  assert.equal(b.stopId, 'sa-9')
})

test('legacy fallback by goal only when exactly one card for that goal is unresolved', () => {
  const goal = 'Summarise the doc'
  const running = id => delegateCall(id, { goal }, { status: 'running', startedAt: T0 })
  const settled = delegateCall('d0', { goal }, { startedAt: T0 - 120_000, result: JSON.stringify({ results: [{ task_index: 0, status: 'completed', summary: 'Old summary' }] }) })
  const frame = c => c.frame('subagent.start', { goal, task_index: 0, task_count: 1, subagent_id: 'sa-5' }, T0 + 1000)

  // One unresolved card (the settled legacy one is not a candidate): it gets the child.
  const one = chatWith([...turn('u0', [settled], T0 - 121_000), ...turn('u1', [running('d1')])])
  frame(one)
  const [old, live] = helpers(one.get().items, { busy: true, subagents: one.get().subagents })
  assert.equal(old.state, 'done')
  assert.equal(old.answer, 'Old summary')
  assert.equal(old.stopId, undefined)
  assert.equal(live.stopId, 'sa-5')

  // Two unresolved cards with the same goal: no live status, no Stop, for either.
  const two = chatWith([...turn('u1', [running('d1')]), ...turn('u2', [running('d2')])])
  frame(two)
  const cards = helpers(two.get().items, { busy: true, subagents: two.get().subagents })
  assert.equal(cards.length, 2)
  assert.ok(cards.every(card => card.stopId === undefined), 'ambiguous: no Stop')
  assert.ok(cards.every(card => card.startedAt === T0), 'ambiguous: no live start time either')
})

test('the goal fallback never hands over a child stamped with a delegation id another card owns', () => {
  const goal = 'Draft reply'
  const owner = delegateCall('d1', { tasks: [{ goal }] }, { startedAt: T0, result: JSON.stringify({ status: 'dispatched', delegation_id: 'dlg-1', goals: [goal] }) })
  const pending = delegateCall('d2', { tasks: [{ goal }] }, { status: 'running', startedAt: T0 + 1000 })
  const chat = chatWith(turn('u1', [owner, pending]))
  chat.frame('subagent.start', { goal, task_index: 0, task_count: 1, subagent_id: 'sa-1', delegation_id: 'dlg-1' }, T0 + 2000)
  const [a, b] = helpers(chat.get().items, { busy: true, subagents: chat.get().subagents })
  assert.equal(a.stopId, 'sa-1')
  assert.equal(b.stopId, undefined)
})

// ── 2. file cards from the tool result ────────────────────────────────────

const files = (items, opts = {}) => withTurnWork(items, opts).filter(item => item.kind === 'turn-files').flatMap(item => item.files.map(file => file.path))

test('a file card opens the path the tool RESULT wrote, not the argument it was given', () => {
  // tools/file_tools.py write_file_tool: resolved_path + files_modified are the absolute path written.
  const write = tool('w1', { name: 'write_file', args: JSON.stringify({ path: 'notes.md', content: 'x' }), result: JSON.stringify({ bytes_written: 1, resolved_path: '/work/proj/notes.md', files_modified: ['/work/proj/notes.md'] }) })
  // patch_tool: files_modified (+ resolved_path for one file); a V4A add is in files_modified too.
  const patch = tool('w2', { name: 'patch', args: JSON.stringify({ mode: 'patch', patch: '*** Begin Patch\n*** Update File: ../elsewhere/a.py\n*** End Patch' }), result: JSON.stringify({ success: true, diff: '…', files_modified: ['/work/proj/src/a.py', '/work/proj/src/b.py'] }) })
  assert.deepEqual(editedFiles(write), ['/work/proj/notes.md'])
  assert.deepEqual(editedFiles(patch), ['/work/proj/src/a.py', '/work/proj/src/b.py'])
  assert.deepEqual(files(turn('u1', [write, patch])), ['/work/proj/notes.md', '/work/proj/src/a.py', '/work/proj/src/b.py'])
})

test('no path in the result: no card, even with an absolute argument', () => {
  const legacy = tool('w1', { name: 'write_file', args: JSON.stringify({ path: '/work/plan.md', content: 'x' }), result: '{"bytes_written": 1}' })
  const unparsed = tool('w2', { name: 'write_file', args: JSON.stringify({ path: '/work/plan.md', content: 'x' }) })
  assert.deepEqual(editedFiles(legacy), [])
  assert.deepEqual(editedFiles(unparsed), [])
  assert.deepEqual(files(turn('u1', [legacy, unparsed])), [])
})

test('a relative path in an older result resolves against the session\'s working folder, or shows no card', () => {
  const old = tool('w1', { name: 'patch', args: JSON.stringify({ path: 'src/a.py', old_string: 'a', new_string: 'b' }), result: JSON.stringify({ success: true, files_modified: ['src/a.py', './docs/../README.md'] }) })
  assert.deepEqual(editedFiles(old), [], 'no working folder known: no card')
  assert.deepEqual(editedFiles(old, { cwd: '/work/proj/' }), ['/work/proj/src/a.py', '/work/proj/README.md'])
  assert.deepEqual(files(turn('u1', [old])), [])
  assert.deepEqual(files(turn('u1', [old]), { cwd: '/work/proj' }), ['/work/proj/src/a.py', '/work/proj/README.md'])
})

test('MEDIA: dedupe compares resolved absolute paths', () => {
  const write = tool('w1', { name: 'write_file', args: JSON.stringify({ path: 'out/report.pdf' }), result: JSON.stringify({ resolved_path: '/work/proj/out/report.pdf' }) })
  const items = [
    { kind: 'user', id: 'u1', text: 'go', at: T0 },
    { kind: 'tools', id: 'g', at: T0 + 1000, tools: [write] },
    { kind: 'assistant', id: 'a', text: 'Here.\nMEDIA:/work/proj/./out/report.pdf', at: T0 + 2000 }
  ]
  assert.deepEqual(files(items, { cwd: '/work/proj' }), [], 'the same file, written two ways')
})

test('the working folder comes from Hermes: session.resume info.cwd and session.info frames', async () => {
  let chat = initialChatState([])
  chat = applyEvent(chat, { type: 'session.info', payload: { cwd: '/work/proj', running: false } }, T0)
  assert.equal(chat.cwd, '/work/proj')
  chat = applyEvent(chat, { type: 'session.info', payload: { model: 'm' } }, T0)
  assert.equal(chat.cwd, '/work/proj', 'a frame without cwd keeps it')
  const gw = gateway({ 'session.resume': () => ({ session_id: 'rt-1', message_count: 0, messages: [], running: false, info: { cwd: '/srv/bot' } }) })
  const controller = createChatController(BOT, gw.deps)
  await controller.open()
  assert.equal(controller.get().chat.cwd, '/srv/bot')
})

// ── 3. control calls ──────────────────────────────────────────────────────

// tools/delegate_task_tool.py: action enum spawn / list / steer / stop / continue;
// agent/subagents/registry.py _CONTROL_ACTIONS = {list, steer, stop} return at once.
const listResult = JSON.stringify({ action: 'list', count: 1, subagents: [{ subagent_id: 'sa-1', goal: 'Find flights', status: 'running' }] })
const controls = [
  delegateCall('c1', { action: 'list' }, { result: listResult }),
  delegateCall('c2', { action: 'steer', subagent_id: 'sa-1', message: 'Only direct flights' }, { result: JSON.stringify({ action: 'steer', subagent_id: 'sa-1', status: 'queued' }) }),
  delegateCall('c3', { action: 'stop', subagent_id: 'sa-1' }, { result: JSON.stringify({ action: 'stop', subagent_id: 'sa-1', status: 'interrupt_requested' }) }),
  delegateCall('c4', { action: 'pause', subagent_id: 'sa-1' }, { result: JSON.stringify({ error: "Unknown action 'pause'." }) })
]

test('list / steer / stop (and any other control action) stay ordinary tool rows with their output', () => {
  const items = turn('u1', controls)
  const closed = withTurnWork(items, {})
  assert.equal(closed.filter(item => item.kind === 'helper').length, 0, 'no fake helper cards')
  assert.equal(closed.find(item => item.kind === 'work-fold').steps, 4, 'each is a folded step')
  const shown = withTurnWork(items, { showWork: true })
  assert.equal(shown.filter(item => item.kind === 'helper').length, 0, 'not with "show work rows" either')
  const rows = shown.find(item => item.kind === 'tools').tools
  assert.deepEqual(rows.map(row => row.id), ['c1', 'c2', 'c3', 'c4'])
  assert.equal(rows[0].result, listResult, 'the output stays on the row')
})

test('spawn (named or implied) and a continue that started a run are helper cards', () => {
  const spawn = delegateCall('s1', { action: 'spawn', tasks: [{ goal: 'Find hotels' }] }, { result: JSON.stringify({ results: [{ task_index: 0, status: 'completed', summary: 'Hotel A' }] }) })
  const resumed = delegateCall('k1', { action: 'continue', subagent_id: 'sa-1', message: 'Now book the cheapest' }, { result: JSON.stringify({ status: 'dispatched', delegation_id: 'dlg-7', goals: ['Now book the cheapest'], subagent_ids: ['sa-1'] }) })
  const refused = delegateCall('k2', { action: 'continue', subagent_id: 'sa-9', message: 'Again' }, { result: JSON.stringify({ error: "No finished subagent 'sa-9' in this conversation's spawn tree can be continued" }) })
  const out = withTurnWork(turn('u1', [spawn, resumed, refused]), { showWork: true })
  const cards = out.filter(item => item.kind === 'helper')
  assert.deepEqual(cards.map(card => card.task), ['Find hotels', 'Now book the cheapest'])
  assert.deepEqual(out.find(item => item.kind === 'tools').tools.map(row => row.id), ['k2'], 'a refused continue is a tool row with its error')
})

// ── 4. a continued child starts a new run ─────────────────────────────────

test('continue: complete → spawn_requested → start shows Working with Stop; the next complete shows the new answer', () => {
  const goal = 'Find flights'
  const spawn = delegateCall('d1', { tasks: [{ goal }] }, { startedAt: T0 + 1000, result: JSON.stringify({ status: 'dispatched', delegation_id: 'dlg-1', goals: [goal], subagent_ids: ['sa-1'] }) })
  const chat = chatWith(turn('u1', [spawn]))
  const id = { goal, task_index: 0, task_count: 1, subagent_id: 'sa-1' }
  chat.frame('subagent.start', { ...id, delegation_id: 'dlg-1' }, T0 + 2000)
  chat.frame('subagent.complete', { ...id, delegation_id: 'dlg-1', status: 'completed', summary: 'KLM 10:40', duration_seconds: 30 }, T0 + 32_000)

  // agent/subagents/continuation.py: same subagent_id, a new delegation_id.
  const T1 = T0 + 120_000
  const resume = delegateCall('k1', { action: 'continue', subagent_id: 'sa-1', message: 'Now book it' }, { status: 'running', startedAt: T1 + 1000 })
  let items = [...chat.get().items, ...turn('u2', [resume], T1)]
  const view = () => {
    const all = helpers(items, { busy: true, subagents: chat.get().subagents })
    return { first: all.find(card => card.id === 'helper:d1:0'), again: all.find(card => card.id === 'helper:k1:0') }
  }
  assert.equal(view().again, undefined, 'before the child restarts the continue is still a tool row, not the old run')

  chat.frame('subagent.spawn_requested', id, T1 + 2000)
  chat.frame('subagent.start', { ...id, delegation_id: 'dlg-2' }, T1 + 3000)
  const record = chat.get().subagents['sa-1']
  assert.equal(record.status, 'running')
  assert.equal(record.summary, undefined, 'the old answer is cleared')
  assert.equal(record.durationS, undefined, 'the old duration is cleared')
  assert.equal(record.startedAt, T1 + 2000, 'a new start time')
  let { first, again } = view()
  assert.equal(again.state, 'working')
  assert.equal(again.stopId, 'sa-1', 'Stop is back while it runs')
  assert.equal(again.startedAt, T1 + 2000)
  assert.equal(again.answer, '')
  assert.equal(first.state, 'done', 'the first run\'s card keeps its own run')
  assert.equal(first.answer, 'KLM 10:40')
  assert.equal(first.stopId, undefined)

  chat.frame('subagent.complete', { ...id, delegation_id: 'dlg-2', status: 'completed', summary: 'Booked, ref ABC123', duration_seconds: 12 }, T1 + 15_000)
  ;({ first, again } = view())
  assert.equal(again.state, 'done')
  assert.equal(again.answer, 'Booked, ref ABC123')
  assert.equal(again.durationS, 12)
  assert.equal(again.stopId, undefined)
  assert.equal(first.answer, 'KLM 10:40')
  assert.equal(first.durationS, 30)

  // The continue's dispatch handle arrives: it joins its run by delegation id.
  items = items.map(item => (item.kind === 'tools' && item.tools[0]?.id === 'k1' ? { ...item, tools: [{ ...resume, status: 'done', result: JSON.stringify({ status: 'dispatched', delegation_id: 'dlg-2', subagent_ids: ['sa-1'] }) }] } : item))
  assert.equal(view().again.answer, 'Booked, ref ABC123')
})

test('a frame with a new delegation id for the same child is a new run even without a terminal status between', () => {
  let subagents = {}
  const chat = chatWith([])
  chat.frame('subagent.start', { goal: 'g', task_index: 0, task_count: 1, subagent_id: 'sa-1', delegation_id: 'dlg-1' }, T0)
  chat.frame('subagent.tool', { goal: 'g', task_index: 0, task_count: 1, subagent_id: 'sa-1', delegation_id: 'dlg-1', tool_name: 'web_search', summary: 'half done', duration_seconds: 4 }, T0 + 4000)
  chat.frame('subagent.start', { goal: 'g', task_index: 0, task_count: 1, subagent_id: 'sa-1', delegation_id: 'dlg-2' }, T0 + 9000)
  subagents = chat.get().subagents
  assert.equal(subagents['sa-1'].delegationId, 'dlg-2')
  assert.equal(subagents['sa-1'].startedAt, T0 + 9000)
  assert.equal(subagents['sa-1'].summary, undefined)
  assert.equal(subagents['sa-1'].durationS, undefined)
  assert.equal(subagents['sa-1'].lastTool, undefined)
})
