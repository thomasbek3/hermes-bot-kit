// Batch 43 item 0: turning the override on sets the Desktop settings it needs
// (the classic interface: `hermes.desktop.agentShell.v1` = 'false', through
// the preload's ui-preferences door), saving what was there; turning it off
// restores exactly that, unless the user changed it meanwhile. Without the
// door nothing is written and a one-time banner offers Settings → Appearance.

import assert from 'node:assert/strict'
import test from 'node:test'

import { APPEARANCE_PATH, applyHostSettings, HOST_SETTINGS_KEY, redesignOnScreen, restoreHostSettings, SHELL_KEY } from '../src/core/hostSettings.js'
import { CONTRACT, probeContract } from '../src/core/contract.js'
import { bootPlugin, READY } from './loader-boot.mjs'

/** A fake machine store behind window.hermesDesktop.uiPreferences. */
function machine(values = {}, { exists = true } = {}) {
  const state = { exists, revision: 1, values: { ...values } }
  const writes = []
  return {
    state,
    writes,
    uiPreferences: {
      read: async () => ({ ...state, values: { ...state.values } }),
      write: async payload => {
        writes.push(payload)
        for (const [key, value] of Object.entries(payload.values)) {
          if (value === null) delete state.values[key]
          else state.values[key] = value
        }
        state.revision += 1
        return { ...state, values: { ...state.values } }
      }
    }
  }
}

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return { map, get: (k, f) => (map.has(k) ? map.get(k) : f), set: (k, v) => map.set(k, v) }
}

test('on: the classic interface is applied and what was there is saved first', async () => {
  const bridge = machine({ [SHELL_KEY]: 'true' })
  const storage = memoryStorage()
  const result = await applyHostSettings({ bridge, storage })
  assert.deepEqual(result, { status: 'applied', keys: [SHELL_KEY], wrote: true })
  assert.deepEqual(bridge.writes, [{ values: { [SHELL_KEY]: 'false' } }], 'one write through the door, nothing else')
  const { previous, applied, confirmed } = storage.get(HOST_SETTINGS_KEY)[SHELL_KEY]
  assert.deepEqual({ previous, applied, confirmed }, { previous: 'true', applied: 'false', confirmed: true }, 'recorded, and confirmed once the write landed')
  // Again (a later start): nothing is captured twice, nothing is written.
  assert.equal((await applyHostSettings({ bridge, storage })).status, 'already')
  assert.equal(bridge.writes.length, 1)
})

test('off: exactly what the user had comes back (a never-chosen default is removed again)', async () => {
  const bridge = machine({})
  const storage = memoryStorage()
  await applyHostSettings({ bridge, storage })
  assert.equal(bridge.state.values[SHELL_KEY], 'false')
  const result = await restoreHostSettings({ bridge, storage })
  assert.deepEqual(result, { status: 'restored', restored: [SHELL_KEY], kept: [], wrote: true })
  assert.equal(SHELL_KEY in bridge.state.values, false, 'back to no choice at all')
  assert.deepEqual(storage.get(HOST_SETTINGS_KEY), {})
})

test('a value the user changed while the override was on is kept', async () => {
  const bridge = machine({ [SHELL_KEY]: 'true' })
  const storage = memoryStorage()
  await applyHostSettings({ bridge, storage })
  bridge.state.values[SHELL_KEY] = 'true' // the user switched the redesign back on in Settings
  const result = await restoreHostSettings({ bridge, storage })
  assert.deepEqual(result, { status: 'nothing', restored: [], kept: [SHELL_KEY], wrote: false })
  assert.equal(bridge.writes.length, 1, 'no write over the user\'s choice')
  assert.deepEqual(storage.get(HOST_SETTINGS_KEY), {}, 'and the record is cleared')
})

test('already classic: nothing written, nothing to restore later', async () => {
  const bridge = machine({ [SHELL_KEY]: 'false' })
  const storage = memoryStorage()
  assert.equal((await applyHostSettings({ bridge, storage })).status, 'already')
  assert.equal(bridge.writes.length, 0)
  assert.equal((await restoreHostSettings({ bridge, storage })).status, 'nothing')
})

test('no door, or no machine store yet: nothing is written', async () => {
  const storage = memoryStorage()
  assert.equal((await applyHostSettings({ bridge: null, storage })).status, 'unsupported')
  assert.equal((await applyHostSettings({ bridge: {}, storage })).status, 'unsupported')
  const fresh = machine({}, { exists: false })
  assert.equal((await applyHostSettings({ bridge: fresh, storage })).status, 'unsupported')
  assert.equal(fresh.writes.length, 0)
  assert.equal(redesignOnScreen({ documentElement: { dataset: { shell: 'portal' } } }), true)
  assert.equal(redesignOnScreen({ documentElement: { dataset: {} } }), false)
  assert.equal(APPEARANCE_PATH, '/settings?tab=config:appearance')
})

test('a failed write leaves the record as it was', async () => {
  const bridge = machine({})
  bridge.uiPreferences.write = async () => {
    throw new Error('400: store is full')
  }
  const storage = memoryStorage()
  assert.equal((await applyHostSettings({ bridge, storage })).status, 'failed')
  assert.deepEqual(storage.get(HOST_SETTINGS_KEY, {}), {})
})

test('the contract lists the ui-preferences door as optional, and a capability object probes as present', () => {
  const entry = CONTRACT.find(c => c.id === 'bridge.uiPreferences')
  assert.equal(entry?.required, false)
  const probe = probeContract({ bridge: { api() {}, uiPreferences: { read() {}, write() {} } } })
  assert.equal(probe.entries.find(r => r.id === 'bridge.uiPreferences')?.status, 'ok')
})

const settle = () => new Promise(resolve => setTimeout(resolve, 20))

test('loader: first start applies; the palette toggle off restores; on again re-applies; reload changes nothing', { skip: !READY && 'dev dependencies not installed' }, async t => {
  const store = machine({ [SHELL_KEY]: 'true' })
  const boot = await bootPlugin(t, { tweak: () => undefined })
  // bootPlugin installs its own window.hermesDesktop; add the door to it and start again.
  window.hermesDesktop.uiPreferences = store.uiPreferences
  await boot.reload()
  await settle()
  assert.equal(store.state.values[SHELL_KEY], 'false', 'first start: classic')
  const toggle = boot.panes.find(c => c.data?.id === 'grokbot-override.toggle')
  toggle.data.run() // off
  await settle()
  assert.equal(store.state.values[SHELL_KEY], 'true', 'off: the user\'s value is back')
  toggle.data.run() // on
  await settle()
  assert.equal(store.state.values[SHELL_KEY], 'false', 'on again: classic again')
  const writes = store.writes.length
  await boot.reload()
  await settle()
  assert.equal(store.writes.length, writes, 'a plugin reload writes nothing')
  assert.equal(store.state.values[SHELL_KEY], 'false')
})

test('loader: no door and the redesign on screen → the one-time banner; dismissed, it stays away', { skip: !READY && 'dev dependencies not installed' }, async t => {
  const boot = await bootPlugin(t, { smoke: true, tweak: () => (document.documentElement.dataset.shell = 'portal') })
  t.after(() => delete document.documentElement.dataset.shell)
  await settle()
  assert.equal(boot.internals.app.hostBanner.get(), true)
  assert.equal(boot.store.get('hostSettings'), undefined, 'nothing recorded: nothing was written')
})

test('loader: a dismissed banner is not shown again', { skip: !READY && 'dev dependencies not installed' }, async t => {
  const boot = await bootPlugin(t, { smoke: true, storage: { hostSettingsBanner: true }, tweak: () => (document.documentElement.dataset.shell = 'portal') })
  t.after(() => delete document.documentElement.dataset.shell)
  await settle()
  assert.equal(boot.internals.app.hostBanner.get(), false)
})

test('render: the banner sits in the roster with Open Appearance and Dismiss', async t => {
  const { existsSync, rmSync } = await import('node:fs')
  const { dirname } = await import('node:path')
  const { pathToFileURL } = await import('node:url')
  if (!existsSync(new URL('../node_modules/react-dom', import.meta.url))) return t.skip('dev dependencies not installed')
  const { bundlePreview } = await import('../dev/bundle.mjs')
  const file = await bundlePreview()
  t.after(() => rmSync(dirname(file), { recursive: true, force: true }))
  const m = await import(pathToFileURL(file).href)
  m.appApi.app.hostBanner.set(true)
  const html = m.render({ busy: false })
  assert.match(html, /class="gbo-source-retry gbo-host-banner"[^>]*role="status"/)
  assert.match(html, /turn “Redesigned interface” off in Appearance/)
  assert.match(html, />Open Appearance</)
  assert.match(html, />Dismiss</)
  m.appApi.app.hostBanner.set(false)
  assert.doesNotMatch(m.render({ busy: false }), /gbo-host-banner/)
})
