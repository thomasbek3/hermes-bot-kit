// Review round 1 on the Rakazo-look turn work (core/turnWork.js):
// 1. live child frames join helper cards by Hermes's identity fields
//    (`delegation_id`, `subagent_id`), never by a repeated goal alone;
// 2. edited-file cards take their paths from the tool RESULT;
// 3. delegate_task control calls (list/steer/stop) stay ordinary tool rows;
// 4. a continued child (same subagent_id, new run) shows its new run.

import assert from 'node:assert/strict'
import test from 'node:test'

import { applyEvent, initialChatState } from '../src/core/reducer.js'
import { withTurnWork } from '../src/core/turnWork.js'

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
