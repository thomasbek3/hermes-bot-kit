// Review round 2 on the Rakazo-look turn work (core/turnWork.js):
// 1. a task its backend refused never takes a running sibling's id or Stop;
// 2. a late frame of a child's earlier run never makes that run current again;
// 3. a card's answer is the settled result's full summary, not the capped
//    live one;
// plus every other way a Stop could reach a run that is not the card's own.

import assert from 'node:assert/strict'
import test from 'node:test'

import { applyEvent, initialChatState } from '../src/core/reducer.js'
import { delegateResults, withTurnWork } from '../src/core/turnWork.js'

const T0 = Date.UTC(2026, 11, 8, 9, 0, 0)
const delegateCall = (id, args, extra = {}) => ({ id, name: 'delegate_task', label: 'delegate task', status: 'done', args: JSON.stringify(args), ...extra })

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

// ── 1. refused tasks ──────────────────────────────────────────────────────

// agent/subagents/routes.py refused_entry: the entry of a task its backend refused.
const refusal = index => ({ task_index: index, status: 'error', summary: null, error: 'No route for model x-large', api_calls: 0, duration_seconds: 0, route: { backend: 'acp', refused: true } })
const goals = ['Find flights', 'Find hotels', 'Find cars']
const tasks = goals.map(goal => ({ goal }))

test('a refused task is a Failed card with its reason; the running siblings keep their own ids and Stop', () => {
  // batch.py _dispatched_payload: subagent_ids over the BUILT children only
  // (task 1 was refused, so the ids are for tasks 0 and 2), refused listed apart.
  const call = delegateCall('d1', { tasks }, {
    startedAt: T0 + 1000,
    result: JSON.stringify({ status: 'dispatched', mode: 'background', count: 2, delegation_id: 'dlg-1', goals, subagent_ids: ['sa-a', 'sa-c'], refused: [refusal(1)] })
  })
  const chat = chatWith(turn('u1', [call]))
  chat.frame('subagent.start', { goal: goals[0], task_index: 0, task_count: 3, subagent_id: 'sa-a', delegation_id: 'dlg-1' }, T0 + 2000)
  chat.frame('subagent.start', { goal: goals[2], task_index: 2, task_count: 3, subagent_id: 'sa-c', delegation_id: 'dlg-1' }, T0 + 2000)
  const [flights, hotels, cars] = helpers(chat.get().items, { busy: true, subagents: chat.get().subagents })
  assert.equal(flights.state, 'working')
  assert.equal(flights.stopId, 'sa-a')
  assert.equal(hotels.state, 'failed', 'the refused task is Failed')
  assert.equal(hotels.answer, 'No route for model x-large', 'with the refusal reason')
  assert.equal(hotels.stopId, undefined, 'and no Stop: it has no child')
  assert.equal(cars.state, 'working')
  assert.equal(cars.stopId, 'sa-c', 'the third task keeps its own child')
})

test('delegateResults maps the handle\'s ids onto the runnable task indexes', () => {
  const call = delegateCall('d1', { tasks }, { result: JSON.stringify({ status: 'dispatched', count: 2, delegation_id: 'dlg-1', subagent_ids: ['sa-b', 'sa-c'], refused: [refusal(0)] }) })
  const out = delegateResults(call)
  assert.deepEqual([...out.subagentIds], [[1, 'sa-b'], [2, 'sa-c']])
  assert.equal(out.byIndex.get(0).state, 'failed')
  assert.equal(out.ambiguous.size, 0)
})

test('a joined result keeps a refused entry as a Failed card without Stop', () => {
  // batch.py _run_batch: refused entries are merged into results, sorted by task_index.
  const call = delegateCall('d1', { tasks: tasks.slice(0, 2) }, {
    startedAt: T0 + 1000,
    result: JSON.stringify({ delegation_id: 'dlg-1', results: [{ task_index: 0, status: 'completed', summary: 'KLM', subagent_id: 'sa-a' }, refusal(1)] })
  })
  const [flights, hotels] = helpers(turn('u1', [call]))
  assert.equal(flights.state, 'done')
  assert.equal(hotels.state, 'failed')
  assert.equal(hotels.answer, 'No route for model x-large')
  assert.equal(hotels.stopId, undefined)
})

test('a mapping that does not add up: no live status and no Stop on the cards it would name', () => {
  const start = (chat, index, id) => chat.frame('subagent.start', { goal: goals[index], task_index: index, task_count: 3, subagent_id: id, delegation_id: 'dlg-1' }, T0 + 2000)
  const cases = {
    'too few ids for the runnable tasks': { count: 2, subagent_ids: ['sa-a'], refused: [refusal(1)] },
    'a refusal without a usable index': { count: 2, subagent_ids: ['sa-a', 'sa-c'], refused: [{ status: 'error', error: 'no route' }] },
    'a count that disagrees': { count: 3, subagent_ids: ['sa-a', 'sa-c'], refused: [refusal(1)] },
    'a unit that lists the refused task': { count: 2, subagent_ids: ['sa-a', 'sa-c'], refused: [refusal(1)], units: [{ delegation_id: 'dlg-1-1', task_indexes: [0, 1] }, { delegation_id: 'dlg-1-2', task_indexes: [2] }] }
  }
  for (const [name, handle] of Object.entries(cases)) {
    const call = delegateCall('d1', { tasks }, { startedAt: T0 + 1000, result: JSON.stringify({ status: 'dispatched', mode: 'background', delegation_id: 'dlg-1', goals, ...handle }) })
    const chat = chatWith(turn('u1', [call]))
    start(chat, 0, 'sa-a')
    start(chat, 2, 'sa-c')
    const cards = helpers(chat.get().items, { busy: true, subagents: chat.get().subagents })
    assert.ok(cards.every(card => card.stopId === undefined), `${name}: no Stop`)
    assert.ok(cards.every(card => card.startedAt === T0 + 1000), `${name}: no live start time`)
  }
})

// ── 2. a late frame of an earlier run ─────────────────────────────────────

const goal = 'Find flights'
const ident = { goal, task_index: 0, task_count: 1, subagent_id: 'sa-1' }

function continued() {
  const spawn = delegateCall('d1', { tasks: [{ goal }] }, { startedAt: T0 + 1000, result: JSON.stringify({ status: 'dispatched', delegation_id: 'dlg-1', goals: [goal], subagent_ids: ['sa-1'] }) })
  const T1 = T0 + 120_000
  // agent/subagents/continuation.py: same subagent_id, a new delegation_id.
  const resume = delegateCall('k1', { action: 'continue', subagent_id: 'sa-1', message: 'Now book it' }, { startedAt: T1, result: JSON.stringify({ status: 'dispatched', delegation_id: 'dlg-2', subagent_ids: ['sa-1'] }) })
  const chat = chatWith([...turn('u1', [spawn]), ...turn('u2', [resume], T1 - 1000)])
  chat.frame('subagent.start', { ...ident, delegation_id: 'dlg-1' }, T0 + 2000)
  chat.frame('subagent.complete', { ...ident, delegation_id: 'dlg-1', status: 'completed', summary: 'KLM 10:40', duration_seconds: 30 }, T0 + 32_000)
  chat.frame('subagent.start', { ...ident, delegation_id: 'dlg-2' }, T1 + 1000)
  const view = () => {
    const all = helpers(chat.get().items, { busy: true, subagents: chat.get().subagents })
    return { old: all.find(card => card.id === 'helper:d1:0'), now: all.find(card => card.id === 'helper:k1:0') }
  }
  return { chat, view, T1 }
}

test('old run start/complete → continuation start → old run progress: the old card stays Done, the new one keeps Stop', () => {
  const { chat, view, T1 } = continued()
  for (const type of ['subagent.progress', 'subagent.thinking', 'subagent.tool']) {
    chat.frame(type, { ...ident, delegation_id: 'dlg-1', status: 'running', tool_name: 'web_search', text: 'late' }, T1 + 5000)
    const { old, now } = view()
    assert.equal(old.state, 'done', `${type}: the old card stays Done`)
    assert.equal(old.answer, 'KLM 10:40')
    assert.equal(old.stopId, undefined, `${type}: no Stop on the old card`)
    assert.equal(now.state, 'working', `${type}: the new card stays Working`)
    assert.equal(now.stopId, 'sa-1', `${type}: Stop stays on the new card`)
    const record = chat.get().subagents['sa-1']
    assert.equal(record.delegationId, 'dlg-2', 'the current run is still the continuation')
    assert.equal(record.startedAt, T1 + 1000)
  }
})

test('a late spawn_requested / start / complete of the old run updates only that run', () => {
  const { chat, view, T1 } = continued()
  chat.frame('subagent.start', { ...ident, delegation_id: 'dlg-1' }, T1 + 5000)
  chat.frame('subagent.spawn_requested', { ...ident, delegation_id: 'dlg-1' }, T1 + 5000)
  let { old, now } = view()
  assert.equal(now.state, 'working')
  assert.equal(now.stopId, 'sa-1')
  assert.equal(old.stopId, undefined)
  assert.equal(chat.get().subagents['sa-1'].delegationId, 'dlg-2')
  chat.frame('subagent.complete', { ...ident, delegation_id: 'dlg-1', status: 'completed', summary: 'KLM 10:40 (final)', duration_seconds: 31 }, T1 + 6000)
  ;({ old, now } = view())
  assert.equal(old.answer, 'KLM 10:40 (final)', 'the archived run takes its own late answer')
  assert.equal(now.state, 'working', 'the current run is untouched')
  assert.equal(now.answer, '')
  assert.equal(now.stopId, 'sa-1')
})

test('a non-start frame for a delegation never seen does not become current', () => {
  let subagents = {}
  const frame = (type, payload, at) => (subagents = applyEvent({ ...initialChatState([]), subagents }, { type, payload }, at).subagents)
  frame('subagent.start', { ...ident, delegation_id: 'dlg-2' }, T0)
  frame('subagent.progress', { ...ident, delegation_id: 'dlg-0', text: 'stray' }, T0 + 1000)
  assert.equal(subagents['sa-1'].delegationId, 'dlg-2')
  assert.equal(subagents['sa-1'].status, 'running')
  assert.deepEqual(subagents['sa-1'].past.map(run => run.delegationId), ['dlg-0'])
})

// ── 3. the full answer ────────────────────────────────────────────────────

test('the card\'s answer is the settled result\'s full summary, not the live frame\'s 500-character cut', () => {
  // agent/subagents/child_run.py: the result entry keeps the whole `summary`;
  // the subagent.complete frame carries `summary[:500]`.
  const full = `${'Flight options. '.repeat(60)}Cheapest: KLM 10:40.`
  assert.ok(full.length > 500)
  const call = delegateCall('d1', { tasks: [{ goal }] }, { status: 'running', startedAt: T0 + 1000 })
  const chat = chatWith(turn('u1', [call]))
  chat.frame('subagent.start', { ...ident, delegation_id: 'dlg-1' }, T0 + 2000)
  chat.frame('subagent.complete', { ...ident, delegation_id: 'dlg-1', status: 'completed', summary: full.slice(0, 500), duration_seconds: 30 }, T0 + 32_000)
  const live = helpers(chat.get().items, { subagents: chat.get().subagents })[0]
  assert.equal(live.answer, full.slice(0, 500), 'before the result: the live summary is the fallback')
  const settled = { ...call, status: 'done', result: JSON.stringify({ delegation_id: 'dlg-1', results: [{ task_index: 0, subagent_id: 'sa-1', status: 'completed', summary: full, duration_seconds: 30 }] }) }
  const items = chat.get().items.map(item => (item.kind === 'tools' ? { ...item, tools: [settled] } : item))
  const [card] = helpers(items, { subagents: chat.get().subagents })
  assert.equal(card.answer, full, 'the whole answer, from the settled result')
  assert.equal(card.state, 'done')
})

// ── self-check: Stop only on the card's own current run ───────────────────

test('a settled card never takes a later run of its child whose frames have no delegation id yet', () => {
  const T1 = T0 + 120_000
  const spawn = delegateCall('d1', { tasks: [{ goal }] }, {
    startedAt: T0 + 1000,
    result: JSON.stringify({ delegation_id: 'dlg-1', results: [{ task_index: 0, subagent_id: 'sa-1', status: 'completed', summary: 'KLM 10:40', duration_seconds: 30 }] })
  })
  const resume = delegateCall('k1', { action: 'continue', subagent_id: 'sa-1', message: 'Now book it' }, { status: 'running', startedAt: T1 })
  // A reload: the first run's frames are gone; the continuation's are not stamped yet.
  const chat = chatWith([...turn('u1', [spawn]), ...turn('u2', [resume], T1 - 1000)])
  chat.frame('subagent.spawn_requested', ident, T1 + 500)
  chat.frame('subagent.start', ident, T1 + 1000)
  const all = helpers(chat.get().items, { busy: true, subagents: chat.get().subagents })
  const old = all.find(card => card.id === 'helper:d1:0')
  const now = all.find(card => card.id === 'helper:k1:0')
  assert.equal(old.state, 'done', 'the settled card keeps its own result')
  assert.equal(old.stopId, undefined, 'and gets no Stop for the later run')
  assert.equal(now.state, 'working')
  assert.equal(now.stopId, 'sa-1')
})

test('one live run claimed by two cards: the card whose delegation id it carries, else neither', () => {
  const spawn = delegateCall('d1', { tasks: [{ goal }] }, { startedAt: T0, result: JSON.stringify({ status: 'dispatched', delegation_id: 'dlg-1', goals: [goal], subagent_ids: ['sa-1'] }) })
  const resume = delegateCall('k1', { action: 'continue', subagent_id: 'sa-1', message: 'Now book it' }, { status: 'running', startedAt: T0 + 500 })
  const chat = chatWith(turn('u1', [spawn, resume]))
  chat.frame('subagent.start', ident, T0 + 2000)
  let cards = helpers(chat.get().items, { busy: true, subagents: chat.get().subagents })
  assert.ok(cards.every(card => card.stopId === undefined), 'two weak claims: no Stop on either')
  chat.frame('subagent.progress', { ...ident, delegation_id: 'dlg-1' }, T0 + 3000)
  cards = helpers(chat.get().items, { busy: true, subagents: chat.get().subagents })
  assert.equal(cards.find(card => card.id === 'helper:d1:0').stopId, 'sa-1', 'the stamped run is the spawn card\'s')
  assert.equal(cards.filter(card => card.stopId).length, 1, 'one Stop only')
})

test('a card whose result says its run ended shows that, and no Stop, even while a frame still says running', () => {
  const call = delegateCall('d1', { tasks: [{ goal }] }, {
    startedAt: T0 + 1000,
    result: JSON.stringify({ delegation_id: 'dlg-1', results: [{ task_index: 0, subagent_id: 'sa-1', status: 'completed', summary: 'KLM 10:40' }] })
  })
  const chat = chatWith(turn('u1', [call]))
  chat.frame('subagent.start', { ...ident, delegation_id: 'dlg-1' }, T0 + 2000)
  const [card] = helpers(chat.get().items, { busy: true, subagents: chat.get().subagents })
  assert.equal(card.state, 'done')
  assert.equal(card.stopId, undefined)
})

// ── review round 3 ────────────────────────────────────────────────────────

test('a new same-goal card never gets Stop for an older child it only matches by goal', () => {
  // The older call's card is outside the loaded history page; only its child's
  // frames are known. The new call has no ids yet (still placing its child).
  const fresh = delegateCall('d-new', { goal: 'Check prices' }, { status: 'running', startedAt: T0 + 1000, result: undefined })
  const chat = chatWith(turn('u9', [fresh]))
  chat.frame('subagent.progress', { goal: 'Check prices', task_index: 0, task_count: 1, subagent_id: 'sa-old', delegation_id: 'dlg-old', status: 'running' }, T0 + 1500)
  const [card] = helpers(chat.get().items, { busy: true, subagents: chat.get().subagents })
  assert.ok(card, 'the new call still draws its card')
  assert.equal(card.stopId, undefined, 'no Stop: a goal match is not ownership, it would interrupt sa-old')
})

test('a goal-only join still offers Stop for the run that started after its call', () => {
  const fresh = delegateCall('d-new', { goal: 'Check prices' }, { status: 'running', startedAt: T0 + 1000, result: undefined })
  const chat = chatWith(turn('u10', [fresh]))
  chat.frame('subagent.start', { goal: 'Check prices', task_index: 0, task_count: 1, subagent_id: 'sa-new' }, T0 + 1200)
  const [card] = helpers(chat.get().items, { busy: true, subagents: chat.get().subagents })
  assert.equal(card.stopId, 'sa-new')
})
