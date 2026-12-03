// Review round 2, finding 4 (core side): the widget is told when an intent's
// dispatch begins (`hooks.onDispatch`), right before its submit; from then on
// it offers no Dismiss and its line says `Sending…`.

import assert from 'node:assert/strict'
import test from 'node:test'

import { sentLineState, startSentLine } from '../src/core/directives.js'
import { createChatController } from '../src/core/session.js'
import { BOT, flush, gateway, liveState } from './harness.mjs'

test('onDispatch: once, right before the submit, after the hold', async () => {
  let running = true
  const order = []
  const gw = gateway({
    ...liveState(() => running),
    'prompt.submit': params => (order.push(`submit ${params.text}`), { status: 'streaming', user_row_id: 3 })
  })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const pending = chat.sendIntent('REFRESH', { onHeld: () => order.push('held'), onDispatch: () => order.push('dispatch') })
  for (let i = 0; i < 4; i += 1) await flush()
  assert.deepEqual(order, ['held'])
  running = false
  gw.emit({ type: 'message.complete', session_id: 'rt-1', payload: { text: 'done' } })
  assert.equal((await pending).ok, true)
  assert.deepEqual(order, ['held', 'dispatch', 'submit REFRESH'])
  chat.dispose()
})

test('a dismissed intent is never dispatched', async () => {
  const gw = gateway({ ...liveState(() => true), 'session.resume': () => ({ session_id: 'rt-1', running: true }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  let cancel = null
  let dispatched = 0
  const pending = chat.sendIntent('REFRESH', { onHeld: c => (cancel = c), onDispatch: () => (dispatched += 1) })
  for (let i = 0; i < 4; i += 1) await flush()
  cancel()
  assert.equal((await pending).dismissed, true)
  assert.equal(dispatched, 0)
  chat.dispose()
})

test('a dispatched intent is never offered for Dismiss again, even when it must wait (4001 re-attach)', async () => {
  let running = false
  let refused = false
  const gw = gateway({
    ...liveState(() => running),
    'prompt.submit': () => {
      if (!refused) {
        refused = true
        running = true // the re-attached runtime is busy
        throw Object.assign(new Error('session not found'), { code: 4001 })
      }
      return { status: 'streaming', user_row_id: 4 }
    }
  })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const calls = []
  const pending = chat.sendIntent('REFRESH', { onHeld: () => calls.push('held'), onDispatch: () => calls.push('dispatch') })
  for (let i = 0; i < 6; i += 1) await flush()
  assert.deepEqual(calls, ['dispatch'], 'held again, but no Dismiss offered')
  running = false
  gw.emit({ type: 'message.complete', session_id: 'rt-1', payload: { text: 'done' } })
  assert.equal((await pending).ok, true)
  assert.deepEqual(calls, ['dispatch'], 'dispatch reported once')
  chat.dispose()
})

test('the sending line says Sending…', () => {
  assert.equal(sentLineState(startSentLine('x', 'sending')), 'Sending…')
  assert.match(sentLineState(startSentLine('x', 'waiting'), 'Scholar'), /^Waiting for Scholar to finish…$/)
  assert.equal(sentLineState(startSentLine('x', 'sent')), '')
})
