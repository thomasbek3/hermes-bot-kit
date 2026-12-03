// Ideas from dantemoon1/hermes-bot (MIT), item 4: a bot blocked on the person
// says so in its roster row. The open chat knows the exact kind; chats not
// open are found by a read-only `session.active_list` (status 'waiting') in
// the per-connection background pass, a few bots per pass, waiting ones
// first, and read "Waiting for you" (Hermes does not say what they wait for).

import assert from 'node:assert/strict'
import test from 'node:test'

import { botChatIds, createWaitingTracker, openChatWaitingKind, WAITING_MAX_PER_PASS, WAITING_UNKNOWN_TEXT, waitingText } from '../src/core/waiting.js'
import { bootPlugin, READY, waitFor } from './loader-boot.mjs'

test('the row texts, one per kind', () => {
  assert.equal(waitingText('approval'), 'Waiting for approval')
  assert.equal(waitingText('clarify'), 'Waiting for your answer')
  assert.equal(waitingText('secret'), 'Waiting for a secret')
  assert.equal(waitingText('sudo'), 'Waiting for a password')
  assert.equal(waitingText('vault-unlock'), 'Waiting for a password')
  assert.equal(waitingText('connection'), 'Waiting to connect')
  assert.equal(waitingText('something-new'), WAITING_UNKNOWN_TEXT)
  assert.equal(waitingText(''), '')
})

test('the open chat: a pending approval first, then the waiting request; settled ones do not count', () => {
  const chat = (items, waiting = null) => ({ chat: { items, waiting } })
  assert.equal(openChatWaitingKind(chat([{ kind: 'approval', status: 'pending' }], { kind: 'clarify' })), 'approval')
  assert.equal(openChatWaitingKind(chat([{ kind: 'approval', status: 'approved' }], { kind: 'clarify' })), 'clarify')
  assert.equal(openChatWaitingKind(chat([], { kind: 'sudo' })), 'sudo')
  assert.equal(openChatWaitingKind(chat([], { kind: 'connection', settled: true })), '')
  assert.equal(openChatWaitingKind(chat([], { kind: 'connection' })), 'connection')
  assert.equal(openChatWaitingKind(chat([])), '')
  assert.equal(openChatWaitingKind(null), '')
})

const bot = (name, ids) => ({ name, canonical_session: { id: ids[0], resolved_id: ids[1] } })

function tracker(answer) {
  const asked = []
  let published = {}
  const t = createWaitingTracker({
    keyOf: b => b.name,
    request: async b => {
      asked.push(b.name)
      return answer(b)
    },
    set: next => (published = next),
    now: () => 1000
  })
  return { t, asked, published: () => published }
}

test('a listed waiting Bot Chat marks its row; an answer anywhere clears it on the next pass', async () => {
  const bots = [bot('a', ['a-root', 'a-tip']), bot('b', ['b-root']), bot('nochat', [])]
  let status = 'waiting'
  const { t, asked, published } = tracker(b => ({ sessions: b.name === 'a' ? [{ id: 'rt-a', session_key: 'a-tip', status }] : [] }))
  assert.deepEqual([...botChatIds(bots[0])], ['a-root', 'a-tip'])
  assert.equal(await t.pass('lane', bots), true)
  assert.deepEqual(published(), { a: { since: 1000 } })
  assert.ok(!asked.includes('nochat'), 'a bot without a Bot Chat is never asked')
  status = 'working'
  asked.length = 0
  await t.pass('lane', bots)
  assert.equal(asked[0], 'a', 'a waiting bot is asked first')
  assert.deepEqual(published(), {})
})

test('a few bots per pass, in turn; one answer that lists other bots settles them too', async () => {
  const bots = ['a', 'b', 'c', 'd', 'e'].map(n => bot(n, [`${n}-root`]))
  const { t, asked } = tracker(() => ({ sessions: [] }))
  await t.pass('lane', bots)
  assert.equal(asked.length, WAITING_MAX_PER_PASS)
  await t.pass('lane', bots)
  assert.deepEqual(asked, ['a', 'b', 'c', 'd', 'e', 'a'].slice(0, WAITING_MAX_PER_PASS * 2))

  // A gateway that lists every profile's live sessions answers for all.
  const all = tracker(() => ({ sessions: bots.map(b => ({ id: `rt-${b.name}`, session_key: `${b.name}-root`, status: b.name === 'd' ? 'waiting' : 'idle' })) }))
  await all.t.pass('lane', bots)
  assert.equal(all.asked.length, 1, 'one call settled every listed bot')
  assert.deepEqual(Object.keys(all.published()), ['d'])
})

test('failures keep what rows say and back off; an unsupported gateway is not asked again', async () => {
  const bots = [bot('a', ['a-root'])]
  let mode = 'waiting'
  const { t, asked, published } = tracker(() => {
    if (mode === 'down') throw Object.assign(new Error('socket closed'), { code: 5000 })
    if (mode === 'old') throw Object.assign(new Error('unknown method'), { code: -32601 })
    return { sessions: [{ id: 'a-root', status: 'waiting' }] }
  })
  await t.pass('lane', bots)
  assert.ok(published().a)
  mode = 'down'
  assert.equal(await t.pass('lane', bots), false, 'a failure: the lane backs off')
  assert.ok(published().a, 'unknown is not "answered"')
  mode = 'old'
  assert.equal(await t.pass('lane', bots), true)
  assert.deepEqual(published(), {}, 'a gateway that cannot say: no stale waiting rows')
  asked.length = 0
  await t.pass('lane', bots)
  assert.deepEqual(asked, [], 'never asked again')
})

test('stops when the run is no longer live; forget, prune and reset', async () => {
  const bots = ['a', 'b'].map(n => bot(n, [`${n}-root`]))
  const { t, asked, published } = tracker(b => ({ sessions: [{ id: `${b.name}-root`, status: 'waiting' }] }))
  let alive = true
  const run = t.pass('lane', bots, () => alive)
  alive = false
  await run
  assert.ok(asked.length <= 1)
  alive = true
  await t.pass('lane', bots)
  assert.deepEqual(Object.keys(published()).sort(), ['a', 'b'])
  t.forget('a')
  assert.deepEqual(Object.keys(published()), ['b'])
  t.prune(['a'])
  assert.deepEqual(published(), {})
  await t.pass('lane', bots)
  t.reset()
  assert.deepEqual(published(), {})
})

test('loader-faithful: a bot not open shows "Waiting for you"; the open chat shows exactly what it waits for', { skip: !READY && 'dev dependencies not installed' }, async t => {
  const { panes, workspaces, mount, errors, calls, emit } = await bootPlugin(t, {
    answers: {
      // Scholar's Bot Chat (k-tip) is waiting on its own machine; nothing else is.
      'session.active_list': (params, profile) => ({ sessions: profile === 'scholar' && !params?.current_session_id ? [{ id: 'rt-x', session_key: 'k-tip', status: 'waiting' }] : [] })
    }
  })
  const rosterEl = mount(panes.find(p => p.id === 'roster').render)
  const scholarRow = () => [...rosterEl.querySelectorAll('button.gbo-row')].find(b => b.textContent.includes('Scholar'))
  const securityRow = () => [...rosterEl.querySelectorAll('button.gbo-row')].find(b => b.textContent.includes('Security'))
  await waitFor(() => scholarRow()?.querySelector('.gbo-row-preview.is-waiting')?.textContent === 'Waiting for you', 'the background pass marks Scholar', 15_000)
  const asked = calls.filter(c => c.method === 'session.active_list')
  assert.ok(asked.some(c => c.via === 'home-server::scholar'), 'asked on the bot’s own route')
  assert.equal(securityRow().querySelector('.gbo-row-preview.is-waiting'), null)

  // Open Security; a clarify request arrives in its chat.
  securityRow().click()
  mount((await waitFor(() => workspaces.get('grokbot-override'), 'workspace')).render)
  await waitFor(() => calls.some(c => c.method === 'session.resume'), 'attached')
  emit({ type: 'clarify.request', session_id: 'rt-security', payload: { request_id: 'q1', question: 'Which branch?', choices: ['main', 'dev'] } })
  await waitFor(() => securityRow()?.querySelector('.gbo-row-preview.is-waiting')?.textContent === 'Waiting for your answer', 'the open chat’s exact kind')
  emit({ type: 'clarify.settled', session_id: 'rt-security', payload: { request_id: 'q1' } })
  await waitFor(() => !securityRow()?.querySelector('.gbo-row-preview.is-waiting'), 'answered: the row clears')
  assert.equal(scholarRow().querySelector('.gbo-row-preview.is-waiting').textContent, 'Waiting for you', 'the other row keeps its mark')
  assert.deepEqual(errors, [])
})
