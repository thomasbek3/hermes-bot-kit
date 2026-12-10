// Spec 139: two agents on different machines can carry the SAME Bot Chat id
// (seen live: Phoenix Ads and PaverTurf Meta Ads both `local-12151cc8…`).
// Hermes keys its session state by the bare id, so one bot running lit the
// other's avatar cue, which the owner read as a blue dot that never clears.
// - core: sharedBotChatIds / botChatIdShared find ids carried by 2+ rows
// - loader: a row with a shared id draws no Hermes running cue; a row with a
//   unique id still does; the plugin's own unread dot is unaffected.

import assert from 'node:assert/strict'
import test from 'node:test'

import { botChatIdShared, sharedBotChatIds } from '../src/core/activity.js'
import { bootPlugin, LOCAL, READY, waitFor } from './loader-boot.mjs'

const remote = (conn, title, id) => ({
  name: 'default',
  display_name: title,
  connectionId: conn,
  connectionKind: 'ssh',
  remoteSource: true,
  sourceScoped: true,
  route: { connectionId: conn, mode: 'remote', profile: 'default', targetProfile: 'default' },
  canonical_session: { id, preview: title, last_active: 1, message_count: 3 }
})

test('Spec 139 core: a Bot Chat id carried by two rows is shared; a unique one is not', () => {
  const a = remote('ads-laptop', 'Ads', 'local-same')
  const b = remote('meta-laptop', 'Meta', 'local-same')
  const c = remote('dev-laptop', 'Dev', 'local-own')
  const rows = [a, b, c]
  assert.deepEqual([...sharedBotChatIds(rows)], ['local-same'])
  assert.equal(botChatIdShared(a, rows), true)
  assert.equal(botChatIdShared(b, rows), true)
  assert.equal(botChatIdShared(c, rows), false)
  // the same row listed twice is not a collision
  assert.equal(botChatIdShared(c, [c, c]), false)
  // resolved_id collisions count too
  const d = { ...remote('x-laptop', 'X', 'root-x'), canonical_session: { id: 'root-x', resolved_id: 'local-own' } }
  assert.equal(botChatIdShared(d, [c, d]), true)
  assert.equal(botChatIdShared(c, null), false)
})

test('Spec 139 loader: rows sharing a Bot Chat id draw no bare-id running cue; unique rows keep it', { skip: !READY && 'dev dependencies not installed' }, async t => {
  const ADS = remote('ads-laptop', 'Ads Bot', 'local-same')
  const META = remote('meta-laptop', 'Meta Bot', 'local-same')
  const DEV = remote('dev-laptop', 'Dev Bot', 'local-own')
  const states = { 'local-same': 'working', 'local-own': 'working' }
  const { panes, mount, errors, React } = await bootPlugin(t, {
    rows: [LOCAL, ADS, META, DEV],
    tweak: sdk => {
      sdk.SessionStatusDot = props => globalThis.__fakeDot139(props)
      sdk.markSessionUnreadFinished = () => undefined
      sdk.ackStoredSessionId = () => undefined
    }
  })
  globalThis.__fakeDot139 = ({ storedSessionId }) =>
    React.createElement('span', { className: 'flex' }, React.createElement('span', { role: 'status', className: states[storedSessionId] ? 'size-1.5 rounded-full bg-(--ui-accent)' : 'size-1 rounded-full' }))
  t.after(() => delete globalThis.__fakeDot139)
  const rosterEl = mount(panes.find(p => p.id === 'roster').render)
  const rowOf = name => [...rosterEl.querySelectorAll('button.gbo-row')].find(b => b.textContent.includes(name))
  await waitFor(() => rowOf('Ads Bot') && rowOf('Meta Bot') && rowOf('Dev Bot'), 'the rows')
  assert.equal(rowOf('Ads Bot').querySelector('.gbo-run-dot'), null, 'shared id: no Hermes cue on Ads')
  assert.equal(rowOf('Meta Bot').querySelector('.gbo-run-dot'), null, 'shared id: no Hermes cue on Meta')
  const cue = rowOf('Dev Bot').querySelector('.gbo-row-face .gbo-run-dot [role="status"]')
  assert.ok(cue, 'unique id: the running cue is still drawn')
  assert.match(cue.className, /ui-accent/)
  assert.deepEqual(errors.map(e => `${e.kind}: ${e.error?.message}`), [])
})
