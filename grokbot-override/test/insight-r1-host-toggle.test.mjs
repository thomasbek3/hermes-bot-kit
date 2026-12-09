// Review round 1, P2: rapid on/off toggles must not leave the Desktop
// preference changed. Before, "off" ran its restore while "on" was still
// reading the machine store: the restore found nothing recorded, then the
// late apply forced the classic interface with the override off. Transitions
// now run one at a time, each against the latest toggle.

import assert from 'node:assert/strict'
import test from 'node:test'

import { applyHostSettings, createHostSettingsSync, HOST_SETTINGS_KEY, restoreHostSettings, SHELL_KEY } from '../src/core/hostSettings.js'
import { bootPlugin, READY } from './loader-boot.mjs'

/** A machine store whose next read waits until `release()`. */
function slowMachine(values) {
  const state = { exists: true, revision: 1, values: { ...values } }
  const writes = []
  let gate = null
  return {
    state,
    writes,
    holdNextRead() {
      let release
      gate = new Promise(resolve => (release = resolve))
      return () => release()
    },
    uiPreferences: {
      read: async () => {
        const waiting = gate
        gate = null
        if (waiting) await waiting
        return { ...state, values: { ...state.values } }
      },
      write: async payload => {
        writes.push(payload)
        for (const [key, value] of Object.entries(payload.values)) {
          if (value === null) delete state.values[key]
          else state.values[key] = value
        }
        return { ...state, values: { ...state.values } }
      }
    }
  }
}

function memoryStorage() {
  const map = new Map()
  return { map, get: (k, f) => (map.has(k) ? map.get(k) : f), set: (k, v) => map.set(k, v) }
}

const tick = () => new Promise(resolve => setTimeout(resolve, 10))

test('core: on, then off while the first read is pending → the user\'s original value', async () => {
  const bridge = slowMachine({ [SHELL_KEY]: 'true' })
  const storage = memoryStorage()
  const sync = createHostSettingsSync(on => (on ? applyHostSettings({ bridge, storage }) : restoreHostSettings({ bridge, storage })))
  const release = bridge.holdNextRead()
  const turnedOn = sync(true)
  const turnedOff = sync(false)
  await tick()
  release()
  await Promise.all([turnedOn, turnedOff])
  assert.equal(bridge.state.values[SHELL_KEY], 'true', 'the redesign the user had is back')
  assert.deepEqual(storage.get(HOST_SETTINGS_KEY, {}), {}, 'nothing left to restore')
})

test('core: each run reads the latest toggle; a failing run never blocks the next', async () => {
  const seen = []
  const sync = createHostSettingsSync(async on => {
    seen.push(on)
    if (seen.length === 1) throw new Error('bridge gone')
  })
  sync(true)
  sync(false)
  await sync(true)
  assert.deepEqual(seen, [true, true, true], 'every queued run reconciles to the latest wanted state')
})

test('loader: palette on, then off while the first read is pending → the original value stays', { skip: !READY && 'dev dependencies not installed' }, async t => {
  const store = slowMachine({ [SHELL_KEY]: 'true' })
  const boot = await bootPlugin(t, { storage: { enabled: false }, tweak: () => undefined })
  window.hermesDesktop.uiPreferences = store.uiPreferences
  await boot.reload()
  await tick()
  assert.equal(store.writes.length, 0, 'off at start: nothing applied')
  const toggle = boot.panes.find(c => c.data?.id === 'grokbot-override.toggle')
  const release = store.holdNextRead()
  toggle.data.run() // on: its read waits
  await tick()
  toggle.data.run() // off, before that read answers
  await tick()
  release()
  await tick()
  await tick()
  assert.equal(store.state.values[SHELL_KEY], 'true', 'the late apply did not force the classic interface')
  assert.deepEqual(boot.store.get(HOST_SETTINGS_KEY) || {}, {})
})
