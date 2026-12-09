// Review round 2, P2: cross-window toggles must not lose the user's original
// interface preference. Every Hermes window runs its own transition queue,
// but they share one restore record (plugin storage = this origin's
// localStorage). Before, window B's "off" found the store still at the user's
// value while A's apply write was in flight, read that as "the user changed it"
// and deleted the record; A's write then landed with nothing left to restore.
// Invariant: once all windows settle with the override off everywhere, the
// preference is the user's original value, and the record is never deleted
// before its restore write is confirmed.

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  applyHostSettings,
  createHostSettingsSync,
  HOST_SETTINGS_KEY,
  PENDING_STALE_MS,
  restoreHostSettings,
  SHELL_KEY
} from '../src/core/hostSettings.js'
import { bootPlugin, READY } from './loader-boot.mjs'

/** One machine store (main process) whose writes can be held. */
function machine(values) {
  const state = { exists: true, values: { ...values } }
  const writes = []
  let gate = null
  const snapshot = () => ({ ...state, values: { ...state.values } })
  return {
    state,
    writes,
    holdNextWrite() {
      let release
      gate = new Promise(resolve => (release = resolve))
      return () => release()
    },
    uiPreferences: {
      read: async () => snapshot(),
      write: async payload => {
        const waiting = gate
        gate = null
        if (waiting) await waiting
        writes.push(payload)
        for (const [key, value] of Object.entries(payload.values)) {
          if (value === null) delete state.values[key]
          else state.values[key] = value
        }
        return snapshot()
      }
    }
  }
}

/** Shared plugin storage (one localStorage for every window), JSON like the real one. */
function sharedStorage() {
  const map = new Map()
  return {
    map,
    get: (k, f) => (map.has(k) ? JSON.parse(map.get(k)) : f),
    set: (k, v) => map.set(k, JSON.stringify(v))
  }
}

/** A window: its own queue over the shared machine and record. */
function windowOn(bridge, storage, now = Date.now) {
  return createHostSettingsSync(on => (on ? applyHostSettings({ bridge, storage, now }) : restoreHostSettings({ bridge, storage, now })))
}

const tick = () => new Promise(resolve => setTimeout(resolve, 10))

test('reviewer sequence: A apply write held, B on/off, A off, release → original restored, record gone', async () => {
  const bridge = machine({ [SHELL_KEY]: 'true' })
  const storage = sharedStorage()
  const A = windowOn(bridge, storage)
  const B = windowOn(bridge, storage)
  const release = bridge.holdNextWrite()
  const aOn = A(true) // reads 'true', records it, its write waits
  await tick()
  assert.ok(storage.get(HOST_SETTINGS_KEY, {})[SHELL_KEY], 'A recorded the user value before writing')
  await B(true) // record exists: nothing captured again
  await B(false) // store still 'true' while A's write is in flight: NOT the user's change
  assert.equal(storage.get(HOST_SETTINGS_KEY, {})[SHELL_KEY]?.previous, 'true', 'B kept the record')
  const aOff = A(false)
  await tick()
  release()
  await Promise.all([aOn, aOff])
  await tick()
  assert.equal(bridge.state.values[SHELL_KEY], 'true', 'the user\'s original value is back')
  assert.deepEqual(storage.get(HOST_SETTINGS_KEY, {}), {}, 'nothing left to restore')
})

test('A\'s write lands after every window is off (A never toggles again): an off window\'s re-check restores', async () => {
  const bridge = machine({ [SHELL_KEY]: 'true' })
  const storage = sharedStorage()
  const A = windowOn(bridge, storage)
  const B = windowOn(bridge, storage)
  const release = bridge.holdNextWrite()
  const aOn = A(true)
  await tick()
  await B(false) // pending: left alone (and re-checked once, still pending)
  assert.ok(storage.get(HOST_SETTINGS_KEY, {})[SHELL_KEY], 'record kept while the write is in flight')
  release()
  await aOn
  assert.equal(bridge.state.values[SHELL_KEY], 'false')
  await B() // the storage / preference event from A's window: B re-checks
  assert.equal(bridge.state.values[SHELL_KEY], 'true')
  assert.deepEqual(storage.get(HOST_SETTINGS_KEY, {}), {})
})

test('the record is not deleted while its restore write is unconfirmed, and stays if that write fails', async () => {
  const bridge = machine({ [SHELL_KEY]: 'true' })
  const storage = sharedStorage()
  await applyHostSettings({ bridge, storage })
  const release = bridge.holdNextWrite()
  const off = restoreHostSettings({ bridge, storage })
  await tick()
  assert.equal(storage.get(HOST_SETTINGS_KEY, {})[SHELL_KEY]?.previous, 'true', 'still recorded mid-restore')
  release()
  assert.equal((await off).status, 'restored')
  assert.deepEqual(storage.get(HOST_SETTINGS_KEY, {}), {})

  await applyHostSettings({ bridge, storage })
  bridge.uiPreferences.write = async () => {
    throw new Error('main gone')
  }
  assert.equal((await restoreHostSettings({ bridge, storage })).status, 'failed')
  assert.equal(storage.get(HOST_SETTINGS_KEY, {})[SHELL_KEY]?.previous, 'true', 'a failed restore keeps the record')
})

test('apply never overwrites an existing record; another window\'s restore never clears a newer entry', async () => {
  const bridge = machine({ [SHELL_KEY]: 'true' })
  const storage = sharedStorage()
  await applyHostSettings({ bridge, storage })
  const first = storage.get(HOST_SETTINGS_KEY, {})[SHELL_KEY]
  bridge.state.values[SHELL_KEY] = 'true' // the user turned the redesign back on while on
  await applyHostSettings({ bridge, storage }) // a second window starting: nothing captured again
  assert.deepEqual(storage.get(HOST_SETTINGS_KEY, {})[SHELL_KEY], first)
  assert.equal(bridge.state.values[SHELL_KEY], 'true', 'the user\'s later choice is not overridden')
})

test('an unconfirmed entry whose write never landed goes stale: off drops it, on writes it again keeping the original', async () => {
  const bridge = machine({ [SHELL_KEY]: 'true' })
  const storage = sharedStorage()
  const at = 1_000_000
  storage.set(HOST_SETTINGS_KEY, { [SHELL_KEY]: { previous: 'true', applied: 'false', id: 'x', confirmed: false, at } })
  // Fresh: in flight, left alone by both.
  assert.equal((await restoreHostSettings({ bridge, storage, now: () => at + 1 })).status, 'pending')
  assert.equal((await applyHostSettings({ bridge, storage, now: () => at + 1 })).status, 'pending')
  assert.equal(bridge.writes.length, 0)
  // Stale, override on: written again, `previous` kept, now confirmed.
  assert.equal((await applyHostSettings({ bridge, storage, now: () => at + PENDING_STALE_MS + 1 })).status, 'applied')
  assert.equal(bridge.state.values[SHELL_KEY], 'false')
  const entry = storage.get(HOST_SETTINGS_KEY, {})[SHELL_KEY]
  assert.equal(entry.previous, 'true')
  assert.equal(entry.confirmed, true)
  // Stale, override off, store still at the user's value: nothing to undo, record dropped.
  bridge.state.values[SHELL_KEY] = 'true'
  storage.set(HOST_SETTINGS_KEY, { [SHELL_KEY]: { previous: 'true', applied: 'false', id: 'y', confirmed: false, at } })
  assert.equal((await restoreHostSettings({ bridge, storage, now: () => at + PENDING_STALE_MS + 1 })).status, 'nothing')
  assert.deepEqual(storage.get(HOST_SETTINGS_KEY, {}), {})
})

test('a record from before round 2 (no id/confirmed) still restores', async () => {
  const bridge = machine({ [SHELL_KEY]: 'false' })
  const storage = sharedStorage()
  storage.set(HOST_SETTINGS_KEY, { [SHELL_KEY]: { previous: 'true', applied: 'false' } })
  assert.equal((await restoreHostSettings({ bridge, storage })).status, 'restored')
  assert.equal(bridge.state.values[SHELL_KEY], 'true')
})

test('loader: an off window re-checks on a storage event and undoes a write that landed after everyone turned off', { skip: !READY && 'dev dependencies not installed' }, async t => {
  const store = machine({ [SHELL_KEY]: 'false' })
  const boot = await bootPlugin(t, { storage: { enabled: false }, tweak: () => undefined })
  window.hermesDesktop.uiPreferences = store.uiPreferences
  await boot.reload()
  await tick()
  assert.equal(store.writes.length, 0, 'off, nothing recorded: nothing written')
  // Another window's apply landed and was recorded after this window was off.
  boot.store.set(HOST_SETTINGS_KEY, { [SHELL_KEY]: { previous: 'true', applied: 'false', id: 'other', confirmed: true, at: Date.now() } })
  window.dispatchEvent(new window.StorageEvent('storage', { key: SHELL_KEY, newValue: 'false', oldValue: 'true' }))
  await tick()
  await tick()
  assert.equal(store.state.values[SHELL_KEY], 'true', 'the user\'s value is back')
  assert.deepEqual(boot.store.get(HOST_SETTINGS_KEY) || {}, {})
})

test('loader: a window that is on never restores from an event', { skip: !READY && 'dev dependencies not installed' }, async t => {
  const store = machine({ [SHELL_KEY]: 'true' })
  const boot = await bootPlugin(t, { tweak: () => undefined })
  window.hermesDesktop.uiPreferences = store.uiPreferences
  await boot.reload()
  await tick()
  assert.equal(store.state.values[SHELL_KEY], 'false', 'on: classic')
  window.dispatchEvent(new window.StorageEvent('storage', { key: SHELL_KEY, newValue: 'false', oldValue: 'true' }))
  await tick()
  assert.equal(store.state.values[SHELL_KEY], 'false', 'still classic')
})
