// Review round 2, findings 1 and 2.
//
// 1. `message.complete` reaches the chat before Hermes clears `running` and
//    drains its queue (tui_gateway/prompt_turn.py run_body: the frame is
//    emitted, `running` is cleared in its finally, and the queued prompt is
//    drained after that in _run_post_turn_followups). A held intent released
//    on that frame alone went into the busy queue and merged into a visible
//    envelope. It is now released only once the gateway says the session is
//    idle with nothing queued: `session.active_list` status `idle` and a live
//    snapshot with no `queued` and not `running`; asked again after 1 s,
//    doubling to 5 s.
// 2. A submit refused with 4001 (runtime gone, nothing ran) re-attached and
//    submitted at once, even when the new runtime was busy. It now goes
//    through the same checks again.

import assert from 'node:assert/strict'
import test from 'node:test'

import { createChatController, INTENT_HOLD_MAX_MS, INTENT_IDLE_RECHECK_MAX_MS, INTENT_IDLE_RECHECK_MS } from '../src/core/session.js'
import { BOT, flush, gateway, liveState } from './harness.mjs'

/** Hermes's legacy gateway, reduced, with the order of a turn's end made
 *  explicit: complete() emits message.complete while `running` is still set;
 *  release() clears it; drain() starts the queued envelope. */
function hermesOrderGateway({ submit } = {}) {
  let running = false
  let head = null
  const stored = []
  const gw = gateway({
    ...liveState(() => running, () => Boolean(head)),
    'prompt.submit': params => {
      if (submit) {
        const answer = submit(params)
        if (answer) return answer
      }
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
  const timers = []
  const setTimer = gw.deps.setTimer
  gw.deps.setTimer = (fn, ms) => {
    const timer = { fn, ms, cancelled: false }
    timers.push(timer)
    const cancel = setTimer(fn, ms)
    return () => {
      timer.cancelled = true
      cancel()
    }
  }
  // The idle re-check's timer (session.js names its callback).
  const isRecheck = t => !t.cancelled && !t.fired && t.fn.name === 'intentIdleRecheck'
  const pendingDelays = () => timers.filter(isRecheck).map(t => t.ms)
  /** Fire the pending idle re-check. */
  const recheck = async () => {
    const timer = timers.find(isRecheck)
    assert.ok(timer, 'an idle re-check is scheduled')
    timer.fired = true
    assert.ok(timer.ms <= INTENT_IDLE_RECHECK_MAX_MS)
    await timer.fn()
    for (let i = 0; i < 4; i += 1) await flush()
    return timer.ms
  }
  return {
    gw,
    stored,
    recheck,
    pendingDelays,
    setRunning: value => (running = value),
    complete: () => gw.emit({ type: 'message.complete', session_id: 'rt-1', payload: { text: 'done' } }),
    release: () => (running = false),
    drain: () => {
      if (!head) return
      running = true
      head = null
      gw.emit({ type: 'message.start', session_id: 'rt-1', payload: {} })
    }
  }
}

const submits = gw => gw.calls.filter(c => c.method === 'prompt.submit')
const settle = async () => {
  for (let i = 0; i < 6; i += 1) await flush()
}

test('regression: message.complete alone never releases a held intent; the gateway must say idle with nothing queued', async () => {
  const hermes = hermesOrderGateway()
  const { gw, stored } = hermes
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  await chat.send('write the report')
  await chat.send('and add a summary') // queued behind the running turn
  const pending = chat.sendIntent('APPROVE c-9')
  await settle()
  const before = submits(gw).length

  hermes.complete() // Hermes emits the frame; `running` is still set
  await settle()
  assert.equal(chat.get().chat.busy, false, 'the chat thinks the turn is over')
  assert.equal(submits(gw).length, before, 'active_list still says working: held')

  hermes.release() // `running` cleared, the queued prompt not drained yet
  assert.equal(await hermes.recheck(), INTENT_IDLE_RECHECK_MS)
  assert.equal(submits(gw).length, before, 'idle, but a prompt is queued: held')

  hermes.drain() // the visible queued prompt runs
  await settle()
  assert.equal(chat.get().chat.busy, true)
  hermes.complete()
  hermes.release()
  const result = await pending
  assert.equal(result.ok, true)
  assert.equal(submits(gw).at(-1).params.text, 'APPROVE c-9')
  assert.equal(stored.find(r => r.content === 'APPROVE c-9')?.display_kind, 'hidden')
  assert.ok(!stored.some(r => r.display_kind !== 'hidden' && r.content.includes('APPROVE')), 'never merged into a visible row')
  chat.dispose()
})

test('the gateway is asked again after 1 s, doubling to at most 5 s', async () => {
  const hermes = hermesOrderGateway()
  const { gw } = hermes
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  await chat.send('work')
  const pending = chat.sendIntent('REFRESH')
  await settle()
  hermes.complete() // `running` stays set for a while
  await settle()
  const delays = []
  for (let i = 0; i < 5; i += 1) delays.push(await hermes.recheck())
  assert.deepEqual(delays, [1000, 2000, 4000, 5000, 5000])
  assert.equal(submits(gw).length, 1, 'never submitted while the gateway says working')
  hermes.release()
  await hermes.recheck()
  assert.equal((await pending).ok, true)
  assert.equal(submits(gw).at(-1).params.text, 'REFRESH')
  assert.deepEqual(hermes.pendingDelays(), [], 'nothing left scheduled')
  chat.dispose()
})

test('a gateway that keeps saying working: the 10-minute hold still drops it', async () => {
  const hermes = hermesOrderGateway()
  const { gw } = hermes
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
  await settle()
  hermes.complete()
  await settle()
  await hermes.recheck()
  assert.equal(holds.length, 1)
  holds[0]()
  const result = await pending
  assert.equal(result.ok, false)
  assert.match(result.error, /still busy after 10 minutes/)
  assert.deepEqual(submits(gw).map(c => c.params.text), ['work'])
  chat.dispose()
})

test('a gateway without session.active_list is judged by the live snapshot', async () => {
  let running = true
  const gw = gateway({
    'session.active_list': () => {
      throw Object.assign(new Error('unknown method: session.active_list'), { code: -32601 })
    },
    'session.resume': () => ({ session_id: 'rt-1', message_count: 3, messages: [], running })
  })
  const rechecks = []
  const setTimer = gw.deps.setTimer
  gw.deps.setTimer = (fn, ms) => {
    if (fn.name === 'intentIdleRecheck') rechecks.push(fn)
    return setTimer(fn, ms)
  }
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  assert.equal(chat.get().chat.busy, true, 'the snapshot says a turn runs')
  const pending = chat.sendIntent('REFRESH')
  await settle()
  gw.emit({ type: 'message.complete', session_id: 'rt-1', payload: { text: 'done' } })
  await settle()
  assert.equal(submits(gw).length, 0, 'the snapshot still says running')
  running = false
  assert.equal(rechecks.length, 1)
  rechecks[0]()
  await settle()
  assert.equal((await pending).ok, true)
  assert.equal(submits(gw).length, 1)
  chat.dispose()
})

test('regression: after a 4001 refusal the re-attached runtime is busy: the intent is held, not submitted', async () => {
  let refused = false
  const hermes = hermesOrderGateway({
    submit: params => {
      if (refused || params.text !== 'REFRESH') return null
      refused = true
      // The runtime was reaped (nothing ran); by the re-attach another
      // client's turn is running on the new one.
      hermes.setRunning(true)
      throw Object.assign(new Error('session not found'), { code: 4001 })
    }
  })
  const { gw, stored } = hermes
  let held = 0
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const pending = chat.sendIntent('REFRESH', { onHeld: () => (held += 1) })
  await settle()
  const refreshes = () => submits(gw).filter(c => c.params.text === 'REFRESH').length
  assert.equal(refused, true)
  assert.equal(refreshes(), 1, 'only the refused submit: the retry waits for idle')
  assert.equal(chat.get().chat.busy, true, 're-attached: the snapshot says a turn runs')
  assert.equal(held, 0, 'dispatch had begun: no Dismiss is offered again')
  hermes.complete()
  hermes.release()
  const result = await pending
  assert.equal(result.ok, true)
  assert.equal(refreshes(), 2)
  assert.equal(stored.find(r => r.content === 'REFRESH')?.display_kind, 'hidden')
  chat.dispose()
})

test('a second 4001 on the retry fails the intent (re-attached once only)', async () => {
  const gw = gateway({
    ...liveState(() => false),
    'prompt.submit': () => {
      throw Object.assign(new Error('session not found'), { code: 4001 })
    }
  })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  assert.equal(result.ok, false)
  assert.match(result.error, /session not found/)
  assert.equal(submits(gw).length, 2)
  chat.dispose()
})

test('closed while re-attaching after a 4001: dropped with the closed error', async () => {
  let chat = null
  const gw = gateway({
    ...liveState(() => false),
    'prompt.submit': () => {
      chat.dispose()
      throw Object.assign(new Error('session not found'), { code: 4001 })
    }
  })
  chat = createChatController(BOT, gw.deps)
  await chat.open()
  const result = await chat.sendIntent('REFRESH')
  assert.equal(result.ok, false)
  assert.equal(result.error, 'This chat is closed')
  assert.equal(submits(gw).length, 1)
})
