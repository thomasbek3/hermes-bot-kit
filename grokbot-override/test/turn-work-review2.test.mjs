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
