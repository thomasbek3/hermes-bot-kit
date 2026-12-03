// Review round 3.
//
// 1. A runtime the gateway no longer lists (restart or reap while idle) was
//    treated as busy forever: the intent never reached the re-attach path and
//    failed after 10 minutes. Not listed now falls through to the live
//    snapshot, which names the new runtime; the reconcile adopts it and the
//    intent is submitted there.
// 2. The 10-minute hold is an absolute deadline: a hold that ran out while a
//    submit was in flight (refused with 4001, re-held) is enforced afterwards.

import assert from 'node:assert/strict'
import test from 'node:test'

import { createChatController, INTENT_HOLD_MAX_MS } from '../src/core/session.js'
import { BOT, flush, gateway } from './harness.mjs'

const submits = gw => gw.calls.filter(c => c.method === 'prompt.submit')
const settle = async () => {
  for (let i = 0; i < 8; i += 1) await flush()
}

test('regression: a runtime missing from session.active_list re-attaches instead of holding forever', async () => {
  let runtime = 'rt-1'
  const gw = gateway({
    'session.active_list': () => ({ sessions: [] }), // the gateway restarted: nothing listed
    'session.resume': () => ({ session_id: runtime, message_count: 3, messages: [], running: false })
  })
  const rechecks = []
  const setTimer = gw.deps.setTimer
  gw.deps.setTimer = (fn, ms) => {
    if (fn.name === 'intentIdleRecheck') rechecks.push(fn)
    return setTimer(fn, ms)
  }
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  runtime = 'rt-2' // a fresh resume now mints a new runtime
  const pending = chat.sendIntent('REFRESH')
  await settle()
  for (let i = 0; i < 3 && !submits(gw).length; i += 1) {
    const fn = rechecks.shift()
    if (!fn) break
    fn()
    await settle()
  }
  const result = await pending
  assert.equal(result.ok, true, 'submitted on the re-attached runtime')
  assert.equal(submits(gw).length, 1)
  assert.equal(submits(gw)[0].params.session_id, 'rt-2')
  chat.dispose()
})

test('regression: a hold that expired while a 4001 submit was in flight is still enforced', async () => {
  let clock = 0
  let refusedOnce = false
  const gw = gateway({
    'session.active_list': params => ({ sessions: [{ id: params?.current_session_id, status: 'idle' }] }),
    'session.resume': () => ({ session_id: 'rt-1', message_count: 3, messages: [], running: false }),
    'prompt.submit': () => {
      if (!refusedOnce) {
        refusedOnce = true
        clock += INTENT_HOLD_MAX_MS + 1 // the deadline passes while this submit is in flight
        throw Object.assign(new Error('session not found'), { code: 4001 })
      }
      return { status: 'streaming' }
    }
  })
  gw.deps.now = () => clock
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  assert.equal(result.ok, false)
  assert.match(result.error, /still busy after 10 minutes/)
  assert.equal(submits(gw).length, 1, 'the expired intent is never submitted again')
  chat.dispose()
})
