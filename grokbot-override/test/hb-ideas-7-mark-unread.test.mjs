// Ideas from dantemoon1/hermes-bot (MIT), item 7: "Mark as read" / "Mark as
// unread" in a bot row's menu, in the plugin's own unread store
// (core/unreadStore.js, plugin storage; never the gateway's ui_meta), and the
// marks survive a restart like every other entry.

import assert from 'node:assert/strict'
import test from 'node:test'

import { isBotUnread, isEntryUnread, loadUnreadStore, markBotRead, markBotSeen, markBotUnread, observeRoster } from '../src/core/unreadStore.js'
import { bootPlugin, LOCAL, READY, waitFor } from './loader-boot.mjs'
import { menuItem, openMenu } from './loader-surfaces.mjs'

const bot = (count, at = 1762560000) => ({
  name: 'alpha',
  connectionId: 'local',
  connectionKind: 'local',
  sourceScoped: true,
  route: { connectionId: 'local', mode: 'local', profile: 'alpha', targetProfile: 'alpha' },
  canonical_session: { id: 'a-root', resolved_id: 'a-tip', last_active: at, message_count: count, preview: 'hi' }
})
const seenNow = { visible: true, fresh: true, nonEmpty: true, sessionId: 'a-tip', count: 4, lastAt: 1762560000000 }

test('Mark as unread lights the dot; roster polls keep it; Mark as read or opening clears it', () => {
  let store = observeRoster({}, [bot(4)]).store
  assert.equal(isBotUnread(store, bot(4)), false)
  store = markBotUnread(store, bot(4)).store
  assert.equal(isBotUnread(store, bot(4)), true)
  assert.equal(markBotUnread(store, bot(4)).changed, false, 'marking twice changes nothing')
  // The same activity polled again, and newer activity, keep the mark.
  assert.equal(observeRoster(store, [bot(4)]).changed, false)
  const moved = observeRoster(store, [bot(5, 1762560060)]).store
  assert.equal(isBotUnread(moved, bot(5, 1762560060)), true)
  // Mark as read: seen = latest, mark dropped.
  const read = markBotRead(moved, bot(5, 1762560060)).store
  assert.equal(isBotUnread(read, bot(5, 1762560060)), false)
  assert.equal(read['local::alpha'].manualUnread, undefined)
  // Opening the bot (a fresh visible read) clears a manual mark too.
  const opened = markBotSeen(store, bot(4), [], seenNow).store
  assert.equal(isBotUnread(opened, bot(4)), false)
})

test('Mark as read clears a real unread; a bot never observed can still be marked unread', () => {
  let store = observeRoster({}, [bot(4)]).store
  store = observeRoster(store, [bot(6, 1762560120)]).store
  assert.equal(isBotUnread(store, bot(6, 1762560120)), true, 'real new activity')
  store = markBotRead(store, bot(6, 1762560120)).store
  assert.equal(isBotUnread(store, bot(6, 1762560120)), false)
  assert.equal(markBotRead({}, bot(1)).changed, false, 'nothing observed: nothing to read')
  const fresh = markBotUnread({}, bot(2)).store
  assert.equal(isBotUnread(fresh, bot(2)), true)
  assert.equal(fresh['local::alpha'].seenCount, 2, 'seeded from the row so later activity still compares')
})

test('the mark is persisted and read back (restart)', () => {
  const store = markBotUnread(observeRoster({}, [bot(4)]).store, bot(4)).store
  const back = loadUnreadStore(JSON.parse(JSON.stringify(store)))
  assert.equal(back['local::alpha'].manualUnread, true)
  assert.equal(isEntryUnread(back['local::alpha']), true)
  assert.equal(loadUnreadStore({ 'local::alpha': { ...back['local::alpha'], manualUnread: 'yes' } })['local::alpha'].manualUnread, undefined, 'only a real true is kept')
})

test('loader-faithful: the row menu marks unread and read in plugin storage only, and the mark survives a restart', { skip: !READY && 'dev dependencies not installed' }, async t => {
  const rows = [{ ...LOCAL, canonical_session: { ...LOCAL.canonical_session, resolved_id: 's-tip', message_count: 3 } }]
  const { panes, mount, errors, calls, store, reload } = await bootPlugin(t, {
    primitives: true,
    rows,
    answers: { 'profiles.list': () => ({ profiles: rows }) }
  })
  let rosterEl = mount(panes.find(p => p.id === 'roster').render)
  const rowOf = name => [...rosterEl.querySelectorAll('button.gbo-row')].find(b => b.textContent.includes(name))
  const dotOf = el => el?.querySelector('.gbo-unread-dot [role="status"][data-gbo-unread="true"]')
  await waitFor(() => rowOf('Security'), 'the row', 6000)
  // Seeded first (no dot on first sight).
  await waitFor(() => (store.get('unreadStore') || {})['local::security'], 'observed', 6000)
  assert.ok(!dotOf(rowOf('Security')))

  let menu = await openMenu(rosterEl.querySelector('[aria-label="Actions for Security"]'), true)
  assert.equal(menuItem(menu, 'Mark as read'), null)
  menuItem(menu, 'Mark as unread').click()
  await waitFor(() => dotOf(rowOf('Security')), 'the dot after Mark as unread')
  assert.equal((store.get('unreadStore') || {})['local::security'].manualUnread, true, 'in the plugin\'s own storage')
  assert.ok(!calls.some(c => /ui_meta|profiles\.configure|set_meta/.test(`${c.method} ${JSON.stringify(c.params || {})}`)), 'never a gateway write')

  // Simulated Hermes restart: the mark stays.
  await reload()
  rosterEl = mount(panes.find(p => p.id === 'roster').render)
  await waitFor(() => rowOf('Security'), 'the row after restart', 6000)
  await waitFor(() => dotOf(rowOf('Security')), 'still unread after restart', 6000)

  menu = await openMenu(rosterEl.querySelector('[aria-label="Actions for Security"]'), true)
  menuItem(menu, 'Mark as read').click()
  await waitFor(() => !dotOf(rowOf('Security')), 'read again')
  assert.equal((store.get('unreadStore') || {})['local::security'].manualUnread, undefined)
  assert.deepEqual(errors.map(e => `${e.kind}: ${e.error?.message}`), [])
})
