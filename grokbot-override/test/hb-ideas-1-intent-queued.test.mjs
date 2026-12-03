// Ideas from dantemoon1/hermes-bot (MIT), item 1a: a card or widget intent
// sent while the bot is busy must stay hidden. Hermes keeps
// `display_kind: 'hidden'` only on a prompt that waits in the queue; without
// `queued: true` its default busy mode (interrupt) or steer turns the text
// into a live correction recorded with no display kind, which every client
// then draws as a user bubble (tui_gateway/session_auto_continue.py
// `_handle_busy_submit`). The fake gateway below follows that rule.

import assert from 'node:assert/strict'
import test from 'node:test'

import { createChatController } from '../src/core/session.js'
import { BOT, gateway, liveState } from './harness.mjs'

/** Hermes's busy submit, reduced: running + not queued = a visible correction;
 *  queued = a held row that keeps its display kind. */
function hermesLikeGateway() {
  let running = false
  const stored = []
  const gw = gateway({
    ...liveState(() => running),
    'prompt.submit': params => {
      if (!running) {
        running = true
        stored.push({ role: 'user', content: params.text, display_kind: params.display_kind === 'hidden' ? 'hidden' : null })
        return { status: 'streaming' }
      }
      if (!params.queued) {
        stored.push({ role: 'user', content: params.text, display_kind: null })
        return { status: 'redirected' }
      }
      stored.push({ role: 'user', content: params.text, display_kind: params.display_kind === 'hidden' ? 'hidden' : null })
      return { status: 'queued' }
    }
  })
  const endTurn = () => {
    running = false
    gw.emit({ type: 'message.complete', session_id: 'rt-1', payload: { text: 'done' } })
  }
  return { gw, stored, endTurn }
}

test('an intent is always sent hidden AND queued, idle or busy', async () => {
  const { gw } = hermesLikeGateway()
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  assert.equal((await chat.sendIntent('REFRESH')).ok, true)
  const first = gw.calls.filter(c => c.method === 'prompt.submit').at(-1).params
  assert.equal(first.display_kind, 'hidden')
  assert.equal(first.queued, true, 'idle: queued is harmless, the turn starts at once')
  assert.equal(chat.get().chat.busy, true)
  chat.dispose()
})

test('regression: an intent to a busy bot is held, then sent hidden, never a visible correction row', async () => {
  const { gw, stored, endTurn } = hermesLikeGateway()
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  assert.equal(await chat.send('write the report'), true)
  assert.equal(chat.get().chat.busy, true, 'the bot is working')
  const pending = chat.sendIntent('APPROVE c-9 send it')
  await new Promise(resolve => setImmediate(resolve))
  assert.ok(!gw.calls.some(c => c.method === 'prompt.submit' && c.params.text === 'APPROVE c-9 send it'), 'held while busy (review r1 #1)')
  endTurn()
  const items = chat.get().chat.items.length
  const result = await pending
  assert.equal(result.ok, true)
  assert.equal(result.status, 'streaming', 'sent on the idle path')
  const submit = gw.calls.filter(c => c.method === 'prompt.submit').at(-1).params
  assert.equal(submit.queued, true)
  assert.equal(submit.display_kind, 'hidden')
  const row = stored.find(r => r.content === 'APPROVE c-9 send it')
  assert.equal(row.display_kind, 'hidden', 'stored hidden, so no client draws it')
  assert.equal(chat.get().chat.items.length, items, 'no bubble added for the click')
  chat.dispose()
})
