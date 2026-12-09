// Batch 43 item 0: turning the override on also sets the Hermes Desktop
// settings its look depends on; turning it off restores exactly what the
// user had, unless they changed that setting themselves in between.
//
// Today that is one setting: Hermes v1.0.0's "Redesigned interface"
// (Settings → Appearance) must be off for the Grokbot look. It is the shared
// UI preference `hermes.desktop.agentShell.v1` ('false' = classic; absent =
// the default, the redesign while its release flag is on), held by
// apps/desktop/src/store/shell-variant.ts ($shellChoice, setPortalPreferred)
// and mirrored machine-wide by electron/ui-preferences.ts.
//
// The door: the desktop preload's ui-preferences capability
// (`window.hermesDesktop.uiPreferences.read()` / `.write({ values })`,
// electron/preload.ts:45-55). Main writes the machine store under its lock
// and pushes the new snapshot to EVERY window, the writer included
// (electron/ui-preferences-ipc.ts broadcast); each window's sync adopts it
// and fires a same-window `storage` event (src/lib/ui-preferences/sync.ts
// announce), which the persistent atom follows (src/lib/persisted.ts), so
// the live window switches to classic without a reload. The plugin never
// touches ui-preferences.json itself. Without that capability (an older or
// browser-hosted shell) nothing is written: the override shows a one-time
// banner whose button opens Settings → Appearance.
//
// What was there before is kept in the override's plugin storage
// (`hostSettings`: { <key>: { previous, applied } }); a value recorded is
// never captured again until it has been restored, so the override's own
// value is never mistaken for the user's.
//
// Profile / gateway settings the batch's sections depend on (webhooks on)
// are NOT changed here: those sections show a "needs …" state with their own
// one-click "Turn on" that says when it takes effect.

export const SHELL_KEY = 'hermes.desktop.agentShell.v1'
export const HOST_SETTINGS_KEY = 'hostSettings'
export const BANNER_KEY = 'hostSettingsBanner'
export const APPEARANCE_PATH = '/settings?tab=config:appearance'

/** The Desktop settings the override needs while it is on. */
export const NEEDED_SETTINGS = Object.freeze([{ key: SHELL_KEY, value: 'false', label: 'Redesigned interface off (Settings → Appearance)' }])

function capability(bridge) {
  const prefs = bridge?.uiPreferences
  return prefs && typeof prefs.read === 'function' && typeof prefs.write === 'function' ? prefs : null
}

function cleanRecord(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [key, entry] of Object.entries(raw)) {
    if (!entry || typeof entry !== 'object') continue
    const previous = typeof entry.previous === 'string' ? entry.previous : null
    if (typeof entry.applied === 'string') out[key] = { previous, applied: entry.applied }
  }
  return out
}

const valueOf = (snapshot, key) => {
  const value = snapshot?.values?.[key]
  return typeof value === 'string' ? value : null
}

/**
 * Apply what the override needs. `storage`: { get(key, fallback), set(key, value) }.
 * Resolves { status: 'applied' | 'already' | 'unsupported' | 'failed', keys }.
 */
export async function applyHostSettings({ bridge, storage, needed = NEEDED_SETTINGS }) {
  const prefs = capability(bridge)
  if (!prefs) return { status: 'unsupported', keys: [] }
  let snapshot
  try {
    snapshot = await prefs.read()
  } catch {
    return { status: 'failed', keys: [] }
  }
  // No machine store yet: its first writer must be Hermes's own sync (the
  // seed), so nothing is written ahead of it.
  if (!snapshot?.exists) return { status: 'unsupported', keys: [] }
  const record = cleanRecord(storage.get(HOST_SETTINGS_KEY, {}))
  const values = {}
  const next = { ...record }
  for (const need of needed) {
    if (record[need.key]) continue // set earlier and not restored yet
    const current = valueOf(snapshot, need.key)
    if (current === need.value) continue // already so: nothing to restore later
    next[need.key] = { previous: current, applied: need.value }
    values[need.key] = need.value
  }
  const keys = Object.keys(values)
  if (!keys.length) return { status: 'already', keys }
  // Record first: the user's value is never lost to a write that lands
  // after the window closed.
  storage.set(HOST_SETTINGS_KEY, next)
  try {
    await prefs.write({ values })
    return { status: 'applied', keys }
  } catch {
    storage.set(HOST_SETTINGS_KEY, record)
    return { status: 'failed', keys: [] }
  }
}

/**
 * Put back what the user had: only settings still at the override's value
 * (one the user changed while the override was on is theirs and is kept).
 * Resolves { status: 'restored' | 'nothing' | 'unsupported' | 'failed', restored, kept }.
 */
export async function restoreHostSettings({ bridge, storage }) {
  const record = cleanRecord(storage.get(HOST_SETTINGS_KEY, {}))
  const entries = Object.entries(record)
  if (!entries.length) return { status: 'nothing', restored: [], kept: [] }
  const prefs = capability(bridge)
  if (!prefs) return { status: 'unsupported', restored: [], kept: [] }
  let snapshot
  try {
    snapshot = await prefs.read()
  } catch {
    return { status: 'failed', restored: [], kept: [] }
  }
  const values = {}
  const kept = []
  for (const [key, entry] of entries) {
    if (valueOf(snapshot, key) === entry.applied) values[key] = entry.previous // null removes: back to the default
    else kept.push(key)
  }
  const restored = Object.keys(values)
  try {
    if (restored.length) await prefs.write({ values })
  } catch {
    return { status: 'failed', restored: [], kept }
  }
  storage.set(HOST_SETTINGS_KEY, {})
  return { status: restored.length ? 'restored' : 'nothing', restored, kept }
}

/**
 * Serialize on/off transitions (review round 1, P2): `request(on)` records
 * the latest wanted state and queues one `reconcile(on)` run after the runs
 * already queued; each run reads the latest wanted state when it starts, so
 * on → off while an apply is still reading ends restored (the off run waits
 * for the apply, then restores), and a late apply never lands after an off.
 * Resolves when the queued run is done; a failing run never blocks the next.
 */
export function createHostSettingsSync(reconcile) {
  let wanted = false
  let tail = Promise.resolve()
  return function request(on) {
    wanted = Boolean(on)
    const run = () => reconcile(wanted)
    tail = tail.then(run, run).catch(() => undefined)
    return tail
  }
}

/** True when the redesigned shell is on screen (`<html data-shell="portal">`,
 *  shell-variant.ts installShellAttribute). */
export function redesignOnScreen(doc) {
  try {
    return doc?.documentElement?.dataset?.shell === 'portal'
  } catch {
    return false
  }
}
