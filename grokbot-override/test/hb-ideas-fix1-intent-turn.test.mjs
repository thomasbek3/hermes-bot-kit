// Review round 1, finding 4: a widget's `Updated` followed the wrong turn
// (it counted busy changes, so a turn queued ahead of the intent passed for
// it). sendIntent's `ended` follows the turn the intent's own receipt names,
// on the runtime the submit went to. (Round 2, finding 3, made the match an
// identity: see hb-ideas-fix2-intent-identity.test.mjs. Here the legacy idle
// receipt names its stored user row, `user_row_id`, and the completion
// carries it as `persisted_turn.user_row_id`.)

import assert from 'node:assert/strict'
import test from 'node:test'

import { createChatController } from '../src/core/session.js'
import { BOT, flush, gateway, liveState } from './harness.mjs'

// The gateway says idle when asked (sendIntent asks before every submit).
const IDLE = liveState(() => false)
const ROW = 41

const complete = (gw, payload = { text: 'done', persisted_turn: { row_ids: [ROW, ROW + 1], complete: true, user_row_id: ROW } }) =>
  gw.emit({ type: 'message.complete', session_id: 'rt-1', payload })
const start = gw => gw.emit({ type: 'message.start', session_id: 'rt-1', payload: {} })

function settledSoon(promise) {
  let state = 'pending'
  promise.then(v => (state = v))
  return () => state
}

test('ended: resolves true when the intent’s own turn completes, not before', async () => {
  const gw = gateway({ ...IDLE, 'prompt.submit': () => ({ status: 'streaming', user_row_id: ROW }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  assert.equal(result.ok, true)
  const ended = settledSoon(result.ended)
  start(gw)
  await flush()
  assert.equal(ended(), 'pending')
  complete(gw)
  await flush()
  assert.equal(ended(), true)
  chat.dispose()
})

test('ended: a failed turn (new error item) resolves false', async () => {
  const gw = gateway({ ...IDLE, 'prompt.submit': () => ({ status: 'streaming', user_row_id: ROW }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  const ended = settledSoon(result.ended)
  complete(gw, { status: 'error', error: 'boom', text: 'boom', persisted_turn: { row_ids: [ROW], complete: false, user_row_id: ROW } })
  await flush()
  assert.equal(ended(), false)
  chat.dispose()
})

test('a legacy `queued` receipt (a turn started first) names no turn: no `ended`, every turn end is reported', async () => {
  const gw = gateway({ ...IDLE, 'prompt.submit': () => ({ status: 'queued' }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  assert.equal(result.ok, true)
  assert.equal(result.ended, undefined, 'no Updated can be claimed')
  const seen = []
  const off = result.onTurnEnd(ok => seen.push(ok))
  start(gw)
  complete(gw)
  await flush()
  start(gw)
  complete(gw, { status: 'error', error: 'boom', text: 'boom' })
  await flush()
  assert.deepEqual(seen, [true, false])
  off()
  start(gw)
  complete(gw)
  await flush()
  assert.equal(seen.length, 2, 'unsubscribed')
  chat.dispose()
})

test('ended: a turn that already ended before the receipt arrived still counts', async () => {
  let gwRef = null
  const gw = gateway({
    ...IDLE,
    'prompt.submit': () => {
      // The whole turn runs while prompt.submit is in flight.
      gwRef.emit({ type: 'message.start', session_id: 'rt-1', payload: {} })
      gwRef.emit({ type: 'message.complete', session_id: 'rt-1', payload: { text: 'quick', persisted_turn: { row_ids: [ROW], complete: true, user_row_id: ROW } } })
      return { status: 'streaming', user_row_id: ROW }
    }
  })
  gwRef = gw
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  assert.equal(await result.ended, true)
  assert.equal(chat.get().chat.busy, false, 'a finished turn does not leave the chat busy')
  chat.dispose()
})

test('ended: a closed chat resolves false', async () => {
  const gw = gateway({ ...IDLE, 'prompt.submit': () => ({ status: 'streaming', user_row_id: ROW }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  chat.dispose()
  assert.equal(await result.ended, false)
})
