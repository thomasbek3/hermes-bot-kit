// Review round 1, finding 5: the waiting scan starved bots. Each pass asked
// the waiting bots first, so with 3 bots permanently waiting (the cap is 3)
// a 4th bot was never asked and never lit. Now at least one slot per pass
// goes to bots not known to be waiting, and both groups take turns.

import assert from 'node:assert/strict'
import test from 'node:test'

import { createWaitingTracker, WAITING_MAX_PER_PASS } from '../src/core/waiting.js'

const bot = name => ({ name, canonical_session: { id: `${name}-root` } })

function tracker(waitingNames) {
  const asked = []
  let published = {}
  const t = createWaitingTracker({
    keyOf: b => b.name,
    request: async b => {
      asked.push(b.name)
      return { sessions: [{ id: `rt-${b.name}`, session_key: `${b.name}-root`, status: waitingNames.has(b.name) ? 'waiting' : 'working' }] }
    },
    set: next => (published = next),
    now: () => 1000
  })
  return { t, asked, published: () => published }
}

test('regression: 3 bots permanently waiting, the 4th still gets asked and lit', async () => {
  assert.equal(WAITING_MAX_PER_PASS, 3, 'the cap is unchanged')
  const bots = ['a', 'b', 'c', 'd'].map(bot)
  const waiting = new Set(['a', 'b', 'c'])
  const { t, asked, published } = tracker(waiting)
  await t.pass('lane', bots) // a, b, c lit
  assert.deepEqual(Object.keys(published()).sort(), ['a', 'b', 'c'])
  waiting.add('d') // d starts waiting while a, b, c still wait
  for (let i = 0; i < 2; i += 1) {
    asked.length = 0
    await t.pass('lane', bots)
    assert.ok(asked.length <= 3, 'never more than 3 requests a pass')
  }
  assert.deepEqual(Object.keys(published()).sort(), ['a', 'b', 'c', 'd'], 'the 4th bot is found')
})

test('every not-waiting bot is reached within as many passes as there are of them, while others wait', async () => {
  const bots = ['w1', 'w2', 'w3', 'w4', 'n1', 'n2', 'n3', 'n4', 'n5'].map(bot)
  const waiting = new Set(['w1', 'w2', 'w3', 'w4'])
  const { t, asked } = tracker(waiting)
  await t.pass('lane', bots)
  await t.pass('lane', bots)
  await t.pass('lane', bots) // all four waiting ones are known by now
  asked.length = 0
  const rest = ['n1', 'n2', 'n3', 'n4', 'n5']
  for (let i = 0; i < rest.length; i += 1) await t.pass('lane', bots)
  for (const name of rest) assert.ok(asked.includes(name), `${name} asked`)
  for (const name of ['w1', 'w2', 'w3', 'w4']) assert.ok(asked.includes(name), `${name} re-checked in turn`)
})
