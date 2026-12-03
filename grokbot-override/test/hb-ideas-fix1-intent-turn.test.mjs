// Review round 1, finding 4: a widget's `Updated` followed the wrong turn
// (it counted busy changes, so a turn queued ahead of the intent passed for
// it). Now the intent's own accepted submit names its turn: sendIntent's
// `ended` resolves at the end of THAT turn on the runtime the submit went to.

import assert from 'node:assert/strict'
import test from 'node:test'

import { createChatController } from '../src/core/session.js'
import { BOT, flush, gateway, liveState } from './harness.mjs'

// The gateway says idle when asked (sendIntent asks before every submit).
const IDLE = liveState(() => false)

const complete = (gw, payload = { text: 'done' }) => gw.emit({ type: 'message.complete', session_id: 'rt-1', payload })
const start = gw => gw.emit({ type: 'message.start', session_id: 'rt-1', payload: {} })

function settledSoon(promise) {
  let state = 'pending'
  promise.then(v => (state = v))
  return () => state
}

test('ended: resolves true when the intent’s own turn completes, not before', async () => {
  const gw = gateway({ ...IDLE, 'prompt.submit': () => ({ status: 'streaming' }) })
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
  const gw = gateway({ ...IDLE, 'prompt.submit': () => ({ status: 'streaming' }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  const ended = settledSoon(result.ended)
  complete(gw, { status: 'error', error: 'boom', text: 'boom' })
  await flush()
  assert.equal(ended(), false)
  chat.dispose()
})

test('regression: a legacy `queued` receipt (a turn started first) follows the turn AFTER the running one', async () => {
  // Another client's turn started between our idle check and the gateway: the
  // legacy busy path answers `queued` with no admission echo.
  const gw = gateway({ ...IDLE, 'prompt.submit': () => ({ status: 'queued' }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  assert.equal(result.ok, true)
  const ended = settledSoon(result.ended)
  start(gw)
  complete(gw) // the running turn: not ours
  await flush()
  assert.equal(ended(), 'pending', 'the turn ahead of it is not ours')
  start(gw)
  complete(gw)
  await flush()
  assert.equal(ended(), true)
  chat.dispose()
})

test('ended: a turn that already ended before the receipt arrived still counts', async () => {
  let gwRef = null
  const gw = gateway({
    ...IDLE,
    'prompt.submit': () => {
      // The whole turn runs while prompt.submit is in flight.
      gwRef.emit({ type: 'message.start', session_id: 'rt-1', payload: {} })
      gwRef.emit({ type: 'message.complete', session_id: 'rt-1', payload: { text: 'quick' } })
      return { status: 'streaming' }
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
  const gw = gateway({ ...IDLE, 'prompt.submit': () => ({ status: 'streaming' }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  chat.dispose()
  assert.equal(await result.ended, false)
})
