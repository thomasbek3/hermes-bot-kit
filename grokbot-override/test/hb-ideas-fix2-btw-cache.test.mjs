// Review round 2, finding 6: answers for dismissed /btw cards filled the
// early-answer cache (answers that arrive before their prompt.btw receipt),
// which kept 8 and then dropped every newer one, so a real early answer could
// be lost. Now: an answer whose task belongs to a dismissed card is ignored
// (the last 64 such task ids are kept), an unmatched early answer is evicted
// after 60 s, and a full cache drops its OLDEST entry, never the newest.

import assert from 'node:assert/strict'
import test from 'node:test'

import { createChatController, EARLY_ASIDE_MAX, EARLY_ASIDE_TTL_MS } from '../src/core/session.js'
import { BOT, flush, gateway } from './harness.mjs'

const asides = chat => chat.get().chat.items.filter(i => i.kind === 'aside')
const answer = (gw, task, text = `answer ${task}`) => gw.emit({ type: 'btw.complete', session_id: 'rt-1', payload: { task_id: task, text } })

/** prompt.btw hands out the task ids the test lines up, in order. */
function btwGateway(tasks) {
  const queue = [...tasks]
  const timers = []
  const gw = gateway({ 'prompt.btw': () => ({ task_id: queue.shift() }) })
  const setTimer = gw.deps.setTimer
  gw.deps.setTimer = (fn, ms) => {
    const cancel = setTimer(fn, ms)
    const timer = { fn, ms, cancelled: false }
    timers.push(timer)
    return () => {
      timer.cancelled = true
      cancel()
    }
  }
  // Run only the timers of one length (the early-answer eviction, not the
  // 3-minute answer wait).
  const fire = async ms => {
    for (const timer of timers.splice(0)) {
      if (timer.ms === ms && !timer.cancelled) await timer.fn()
      else if (!timer.cancelled) timers.push(timer)
    }
    await flush()
  }
  return { gw, fire }
}

test('regression: answers for dismissed cards do not crowd out a real early answer', async () => {
  const dismissed = Array.from({ length: EARLY_ASIDE_MAX }, (_, i) => `gone_${i}`)
  const { gw } = btwGateway([...dismissed, 'real'])
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  for (let i = 0; i < dismissed.length; i += 1) {
    await chat.runSlash(`/btw question ${i}`)
    chat.dismissAside(asides(chat).at(-1).id)
  }
  assert.equal(asides(chat).length, 0)
  // The bot answers every dismissed question after the card closed.
  for (const task of dismissed) answer(gw, task)
  // A new question whose answer outruns its receipt.
  answer(gw, 'real', 'The real answer.')
  await chat.runSlash('/btw the real one?')
  await flush()
  const card = asides(chat)[0]
  assert.equal(card.running, false)
  assert.equal(card.text, 'The real answer.')
  assert.equal(asides(chat).length, 1, 'no dismissed card came back')
  chat.dispose()
})

test('regression: with 9+ unmatched early answers the newest is kept', async () => {
  const { gw } = btwGateway(['t_12'])
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  for (let i = 0; i <= 12; i += 1) answer(gw, `t_${i}`)
  await chat.runSlash('/btw newest?')
  await flush()
  assert.equal(asides(chat)[0].text, 'answer t_12')
  chat.dispose()
})

test('a full cache drops its oldest answer', async () => {
  const { gw } = btwGateway(['t_0', 't_9'])
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  for (let i = 0; i <= 9; i += 1) answer(gw, `t_${i}`)
  await chat.runSlash('/btw oldest?')
  await chat.runSlash('/btw newest?')
  await flush()
  const [oldest, newest] = asides(chat)
  assert.equal(oldest.running, true, 't_0 was evicted: its card still waits')
  assert.equal(newest.text, 'answer t_9')
  chat.dispose()
})

test('an unmatched early answer is evicted after 60 s', async () => {
  const { gw, fire } = btwGateway(['late'])
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  answer(gw, 'late', 'stale')
  await fire(EARLY_ASIDE_TTL_MS)
  await chat.runSlash('/btw late?')
  await flush()
  const card = asides(chat)[0]
  assert.equal(card.running, true, 'the stale answer is gone; the card waits')
  assert.equal(card.text, '')
  chat.dispose()
})

test('an answer that arrives after its dismissed card had its receipt is ignored, not cached', async () => {
  const { gw } = btwGateway(['done', 'next'])
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  await chat.runSlash('/btw first?')
  chat.dismissAside(asides(chat)[0].id)
  answer(gw, 'done')
  await flush()
  assert.equal(asides(chat).length, 0)
  await chat.runSlash('/btw second?')
  answer(gw, 'next', 'second answer')
  await flush()
  assert.deepEqual(asides(chat).map(a => a.text), ['second answer'])
  chat.dispose()
})
