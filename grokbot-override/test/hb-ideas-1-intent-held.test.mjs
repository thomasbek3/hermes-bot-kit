// Review round 1, finding 1: a hidden card/widget intent sent while the bot
// is busy could still become visible. Hermes's legacy busy queue merges a
// text-only prompt into the queued envelope ahead of it, and that envelope
// keeps the FIRST prompt's display kind (tui_gateway/session_auto_continue.py
// `_enqueue_prompt` merge, `_persist_queued_user_row` rewrites the row's text).
// So an intent is never submitted while the bot is busy: it is held here and
// sent once the turn ends, on the idle path, which keeps `display_kind`.
// The fake gateway below follows those rules.

import assert from 'node:assert/strict'
import test from 'node:test'

import { createChatController, INTENT_HOLD_MAX_MS } from '../src/core/session.js'
import { BOT, flush, gateway, liveState } from './harness.mjs'

/** Hermes's prompt.submit, reduced: idle → a row with the sent display kind;
 *  running → the busy queue, where a text-only prompt merges into the head
 *  envelope and takes ITS display kind. */
function hermesLikeGateway() {
  let running = false
  let head = null
  const stored = []
  const gw = gateway({
    ...liveState(() => running, () => Boolean(head)),
    'prompt.submit': params => {
      const kind = params.display_kind === 'hidden' ? 'hidden' : null
      if (!running) {
        running = true
        stored.push({ role: 'user', content: params.text, display_kind: kind })
        return { status: 'streaming' }
      }
      if (head) {
        head.content = `${head.content}\n\n${params.text}`
        return { status: 'queued' }
      }
      head = { role: 'user', content: params.text, display_kind: kind }
      stored.push(head)
      return { status: 'queued' }
    }
  })
  const endTurn = () => {
    running = Boolean(head)
    head = null
    gw.emit({ type: 'message.complete', session_id: 'rt-1', payload: { text: 'done' } })
    if (running) gw.emit({ type: 'message.start', session_id: 'rt-1', payload: {} })
  }
  const setRunning = value => {
    running = value
  }
  return { gw, stored, endTurn, setRunning }
}

const submits = gw => gw.calls.filter(c => c.method === 'prompt.submit')
const visibleRowsWith = (stored, text) => stored.filter(r => r.display_kind !== 'hidden' && r.content.includes(text))

test('regression: an intent behind a visible queued prompt is held, then sent hidden after the turn ends', async () => {
  const { gw, stored, endTurn } = hermesLikeGateway()
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  assert.equal(await chat.send('write the report'), true)
  assert.equal(await chat.send('and add a summary'), true, 'a visible prompt queued behind the running turn')
  assert.equal(chat.get().chat.busy, true)
  const before = submits(gw).length
  let held = 0
  const pending = chat.sendIntent('APPROVE c-9 send it', { onHeld: () => (held += 1) })
  await flush()
  assert.equal(held, 1, 'the widget is told it waits')
  assert.equal(submits(gw).length, before, 'nothing reaches the gateway while the bot is busy')
  endTurn() // the report turn ends; the queued visible prompt drains and runs
  await flush()
  assert.equal(submits(gw).length, before, 'still busy with the drained visible prompt')
  endTurn()
  const result = await pending
  assert.equal(result.ok, true)
  const submit = submits(gw).at(-1).params
  assert.equal(submit.text, 'APPROVE c-9 send it')
  assert.equal(submit.display_kind, 'hidden')
  assert.deepEqual(visibleRowsWith(stored, 'APPROVE'), [], 'never part of a visible row')
  assert.equal(stored.find(r => r.content === 'APPROVE c-9 send it')?.display_kind, 'hidden')
  assert.equal(held, 1, 'told once')
  chat.dispose()
})

test('held intents go out one per turn, in order', async () => {
  const { gw, stored, endTurn } = hermesLikeGateway()
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  await chat.send('work')
  const a = chat.sendIntent('ONE')
  const b = chat.sendIntent('TWO')
  await flush()
  endTurn()
  assert.equal((await a).ok, true)
  await flush()
  assert.deepEqual(submits(gw).map(c => c.params.text), ['work', 'ONE'], 'TWO waits for ONE’s turn')
  endTurn()
  assert.equal((await b).ok, true)
  assert.deepEqual(submits(gw).map(c => c.params.text), ['work', 'ONE', 'TWO'])
  assert.deepEqual(stored.filter(r => r.display_kind === 'hidden').map(r => r.content), ['ONE', 'TWO'])
  chat.dispose()
})

test('Dismiss cancels a held intent; nothing is sent', async () => {
  const { gw, endTurn } = hermesLikeGateway()
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  await chat.send('work')
  let cancel = null
  const pending = chat.sendIntent('REFRESH', { onHeld: c => (cancel = c) })
  await flush()
  assert.equal(typeof cancel, 'function')
  cancel()
  const result = await pending
  assert.equal(result.ok, false)
  assert.equal(result.dismissed, true)
  endTurn()
  await flush()
  assert.deepEqual(submits(gw).map(c => c.params.text), ['work'])
  chat.dispose()
})

test('a closed chat drops a held intent with an error', async () => {
  const { gw } = hermesLikeGateway()
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  await chat.send('work')
  const pending = chat.sendIntent('REFRESH')
  await flush()
  chat.dispose()
  const result = await pending
  assert.equal(result.ok, false)
  assert.equal(result.error, 'This chat is closed')
  assert.deepEqual(submits(gw).map(c => c.params.text), ['work'])
})

test('a 10-minute hold drops the intent with an error', async () => {
  const { gw } = hermesLikeGateway()
  const holds = []
  const setTimer = gw.deps.setTimer
  gw.deps.setTimer = (fn, ms) => {
    if (ms === INTENT_HOLD_MAX_MS) holds.push(fn)
    return setTimer(fn, ms)
  }
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  await chat.send('work')
  const pending = chat.sendIntent('REFRESH')
  await flush()
  assert.equal(holds.length, 1)
  holds[0]()
  const result = await pending
  assert.equal(result.ok, false)
  assert.match(result.error, /still busy after 10 minutes/)
  assert.deepEqual(submits(gw).map(c => c.params.text), ['work'])
  chat.dispose()
})

test('race: a turn that started before the intent attached puts it back on hold', async () => {
  const { gw, stored, endTurn, setRunning } = hermesLikeGateway()
  let resumes = 0
  const chat = createChatController(BOT, {
    ...gw.deps,
    requestForBot: async (bot, method, params, options) => {
      // The intent's own attach: another client's turn is running by now.
      if (method === 'session.resume' && (resumes += 1) === 1) {
        await gw.deps.requestForBot(bot, method, params, options)
        setRunning(true)
        return { session_id: 'rt-1', message_count: 3, messages: [], running: true }
      }
      return gw.deps.requestForBot(bot, method, params, options)
    }
  }, { attachOnOpen: false })
  await chat.open()
  assert.equal(resumes, 0, 'not attached yet: the intent attaches')
  let held = 0
  const pending = chat.sendIntent('REFRESH', { onHeld: () => (held += 1) })
  for (let i = 0; i < 5; i += 1) await flush()
  assert.equal(chat.get().chat.busy, true, 'the snapshot says a turn runs')
  assert.equal(held, 1, 'back on hold')
  assert.equal(submits(gw).length, 0, 'not submitted into the running turn')
  endTurn()
  const result = await pending
  assert.equal(result.ok, true)
  assert.equal(stored.find(r => r.content === 'REFRESH')?.display_kind, 'hidden')
  chat.dispose()
})
