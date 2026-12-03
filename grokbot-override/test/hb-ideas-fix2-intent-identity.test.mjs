// Review round 2, finding 3: `Updated` followed the wrong turn. The turn an
// intent started was picked by counting turn ends, so another turn's end
// could pass for it. Now the completion must carry the identity the receipt
// named:
//  - a canonical receipt (session authority): our `submission_id`, which the
//    completion carries as `persisted_turn.submission_id`
//    (gateway/session_settlement_recovery.py `completion_payload`);
//  - a legacy idle receipt: its `user_row_id` (tui_gateway/methods_prompt.py
//    prompt.submit), carried as `persisted_turn.user_row_id(s)`.
// Ends of other turns are skipped; an end that names nothing resolves
// 'unknown' (never claimed as ours); a receipt that names nothing (the legacy
// `queued` race) gives no `ended` at all.

import assert from 'node:assert/strict'
import test from 'node:test'

import { createChatController } from '../src/core/session.js'
import { BOT, flush, gateway, liveState } from './harness.mjs'

const IDLE = liveState(() => false)
const start = gw => gw.emit({ type: 'message.start', session_id: 'rt-1', payload: {} })
const complete = (gw, persisted) => gw.emit({ type: 'message.complete', session_id: 'rt-1', payload: { text: 'done', ...(persisted ? { persisted_turn: { row_ids: [], complete: true, ...persisted } } : {}) } })

function settledSoon(promise) {
  let state = 'pending'
  promise.then(v => (state = v))
  return () => state
}

test('regression: canonical receipt: another admission’s completion is skipped; ours resolves', async () => {
  let sent = ''
  const gw = gateway({
    ...IDLE,
    'prompt.submit': params => {
      sent = params.submission_id
      return { status: 'queued', admission_id: 'adm-2', submission_id: params.submission_id }
    }
  })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  assert.ok(sent, 'the submit carried a submission id')
  const ended = settledSoon(result.ended)
  complete(gw, { submission_id: 'someone-else' }) // a turn admitted before ours
  await flush()
  assert.equal(ended(), 'pending', 'not ours')
  start(gw)
  complete(gw, { submission_id: sent })
  await flush()
  assert.equal(ended(), true)
  chat.dispose()
})

test('regression: legacy receipt: an end naming another stored row is skipped', async () => {
  const gw = gateway({ ...IDLE, 'prompt.submit': () => ({ status: 'streaming', user_row_id: 77 }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  const ended = settledSoon(result.ended)
  complete(gw, { user_row_id: 76 })
  await flush()
  assert.equal(ended(), 'pending')
  start(gw)
  complete(gw, { user_row_ids: [77, 78] })
  await flush()
  assert.equal(ended(), true)
  chat.dispose()
})

test('an end that names no turn resolves unknown, never true', async () => {
  const gw = gateway({ ...IDLE, 'prompt.submit': () => ({ status: 'streaming', user_row_id: 77 }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  complete(gw, null)
  assert.equal(await result.ended, 'unknown')
  chat.dispose()
})

test('a canonical end without a submission id is unknown, not a match', async () => {
  const gw = gateway({ ...IDLE, 'prompt.submit': params => ({ status: 'queued', submission_id: params.submission_id }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  complete(gw, { user_row_id: 5 })
  assert.equal(await result.ended, 'unknown')
  chat.dispose()
})

test('regression: a receipt that names nothing gives no `ended` (no Updated can be claimed)', async () => {
  const gw = gateway({ ...IDLE, 'prompt.submit': () => ({ status: 'queued' }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  assert.equal(result.ok, true)
  assert.equal(result.ended, undefined)
  assert.equal(typeof result.onTurnEnd, 'function')
  chat.dispose()
})

test('a runtime lost before our turn ends resolves false', async () => {
  const gw = gateway({ ...IDLE, 'prompt.submit': () => ({ status: 'streaming', user_row_id: 9 }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  gw.emit({ type: 'session.reclaimed', session_id: 'rt-1', payload: {} })
  assert.equal(await result.ended, false)
  chat.dispose()
})
