// Review round 1, finding 6: a /btw card dismissed before its prompt.btw
// receipt came back (no task id yet) reappeared: the receipt, an error, the
// answer or the timeout re-created the card. Dismissal is now recorded by
// card id and every later update for that card is ignored.

import assert from 'node:assert/strict'
import test from 'node:test'

import { createChatController } from '../src/core/session.js'
import { BOT, flush, gateway } from './harness.mjs'

const asides = chat => chat.get().chat.items.filter(i => i.kind === 'aside')

/** prompt.btw answers only when the test says so. */
function deferredBtw(answer) {
  let release
  const gate = new Promise(resolve => (release = resolve))
  const gw = gateway({ 'prompt.btw': async () => (await gate, answer()) })
  return { gw, release: () => release() }
}

async function askThenDismiss(gw) {
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const asked = chat.runSlash('/btw what did we decide?')
  await flush()
  const card = asides(chat)[0]
  assert.ok(card, 'the card shows while asking')
  chat.dismissAside(card.id)
  assert.equal(asides(chat).length, 0)
  return { chat, asked }
}

test('regression: dismissed before the receipt, the answer that follows never brings it back', async () => {
  const { gw, release } = deferredBtw(() => ({ task_id: 'btw_1' }))
  const { chat, asked } = await askThenDismiss(gw)
  release()
  await asked
  assert.equal(asides(chat).length, 0, 'the receipt does not bring it back')
  gw.emit({ type: 'btw.complete', session_id: 'rt-1', payload: { task_id: 'btw_1', text: 'To ship on Friday.' } })
  await flush()
  assert.equal(asides(chat).length, 0, 'nor does the answer')
  await gw.runTimers()
  assert.equal(asides(chat).length, 0, 'nor the timeout')
  chat.dispose()
})

test('dismissed before the receipt: an answer that raced ahead of it is ignored too', async () => {
  let gwRef = null
  const { gw, release } = deferredBtw(() => {
    gwRef.emit({ type: 'btw.complete', session_id: 'rt-1', payload: { task_id: 'btw_2', text: 'early' } })
    return { task_id: 'btw_2' }
  })
  gwRef = gw
  const { chat, asked } = await askThenDismiss(gw)
  release()
  await asked
  await flush()
  assert.equal(asides(chat).length, 0)
  chat.dispose()
})

test('dismissed before a refused prompt.btw: the error does not bring it back', async () => {
  const { gw, release } = deferredBtw(() => {
    throw new Error('the bot is offline')
  })
  const { chat, asked } = await askThenDismiss(gw)
  release()
  await asked
  assert.equal(asides(chat).length, 0)
  chat.dispose()
})

test('dismissed before an empty receipt: "No side answer was started" does not bring it back', async () => {
  const { gw, release } = deferredBtw(() => ({}))
  const { chat, asked } = await askThenDismiss(gw)
  release()
  await asked
  assert.equal(asides(chat).length, 0)
  chat.dispose()
})
