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
// What was there before is kept in ONE record in the override's plugin
// storage (`hostSettings`: { <key>: { previous, applied, id, confirmed, at } }).
// Plugin storage is localStorage under `hermes.plugin.<id>.` (Hermes
// src/contrib/plugin.ts createPluginStorage), and every Hermes chat window
// runs in the app's default session (electron/session-windows.ts
// chatWindowWebPreferences: no partition), so the record is shared by all
// windows and their per-window queues (review round 2, P2). Its rules:
// - apply never overwrites an existing entry: the user's value is captured
//   once, before the override's write, and kept until it has been restored;
// - an entry is `confirmed` only once its apply write has landed; until then
//   another window that sees the store still at the old value treats the write
//   as in flight and leaves the entry alone (it is not "the user's change");
// - an entry is removed only after its restore write is confirmed (or when the
//   user changed the setting themselves, or a stale apply never landed);
// - each removal or confirmation re-reads the record and touches only the
//   entry it saw (by `id`), so a window never clears another window's entry.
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

/** An unconfirmed apply older than this never landed (the window that wrote it
 *  closed or crashed): it is no longer treated as in flight. */
export const PENDING_STALE_MS = 30_000

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

function cleanRecord(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [key, entry] of Object.entries(raw)) {
    if (!entry || typeof entry !== 'object') continue
    if (typeof entry.applied !== 'string') continue
    const previous = typeof entry.previous === 'string' ? entry.previous : null
    // Records from before round 2 had no id/confirmed: their write had landed.
    out[key] = {
      previous,
      applied: entry.applied,
      id: typeof entry.id === 'string' ? entry.id : 'legacy',
      confirmed: entry.confirmed !== false,
      at: Number.isFinite(entry.at) ? entry.at : 0
    }
  }
  return out
}

const readRecord = storage => cleanRecord(storage.get(HOST_SETTINGS_KEY, {}))

/** Re-read the shared record and change only the entries still carrying the
 *  ids we saw; `change(entry)` returns the new entry or null to remove it. */
function updateEntries(storage, ids, change) {
  const record = readRecord(storage)
  let changed = false
  for (const [key, id] of Object.entries(ids)) {
    const entry = record[key]
    if (!entry || entry.id !== id) continue
    const next = change(entry, key)
    if (next) record[key] = next
    else delete record[key]
    changed = true
  }
  if (changed) storage.set(HOST_SETTINGS_KEY, record)
}

const valueOf = (snapshot, key) => {
  const value = snapshot?.values?.[key]
  return typeof value === 'string' ? value : null
}

const isStale = (entry, now) => !entry.confirmed && now - entry.at > PENDING_STALE_MS

/**
 * Apply what the override needs. `storage`: { get(key, fallback), set(key, value) }.
 * Resolves { status: 'applied' | 'already' | 'pending' | 'unsupported' | 'failed', keys, wrote }.
 */
export async function applyHostSettings({ bridge, storage, needed = NEEDED_SETTINGS, now = Date.now }) {
  const prefs = capability(bridge)
  if (!prefs) return { status: 'unsupported', keys: [], wrote: false }
  let snapshot
  try {
    snapshot = await prefs.read()
  } catch {
    return { status: 'failed', keys: [], wrote: false }
  }
  // No machine store yet: its first writer must be Hermes's own sync (the
  // seed), so nothing is written ahead of it.
  if (!snapshot?.exists) return { status: 'unsupported', keys: [], wrote: false }
  const record = readRecord(storage)
  const at = now()
  const values = {}
  const fresh = {} // entries we create: key → id
  const revive = {} // stale entries whose write never landed: key → id
  let pending = false
  for (const need of needed) {
    const current = valueOf(snapshot, need.key)
    const entry = record[need.key]
    if (entry) {
      // Recorded earlier and not restored yet: never captured again.
      if (current === entry.applied) {
        if (!entry.confirmed) revive[need.key] = entry.id // it landed after all
        continue
      }
      if (entry.confirmed) continue // the user changed it while on: theirs
      if (!isStale(entry, at)) {
        pending = true // another window's write is still in flight
        continue
      }
      revive[need.key] = entry.id // never landed: write it again, keep `previous`
      values[need.key] = entry.applied
      continue
    }
    if (current === need.value) continue // already so: nothing to restore later
    const id = newId()
    record[need.key] = { previous: current, applied: need.value, id, confirmed: false, at }
    fresh[need.key] = id
    values[need.key] = need.value
  }
  const keys = Object.keys(values)
  if (!keys.length) {
    if (Object.keys(revive).length) updateEntries(storage, revive, entry => ({ ...entry, confirmed: true }))
    return { status: pending ? 'pending' : 'already', keys, wrote: false }
  }
  // Record first (unconfirmed): the user's value is never lost to a write
  // that lands after this window closed.
  if (Object.keys(fresh).length) storage.set(HOST_SETTINGS_KEY, record)
  const touched = { ...fresh, ...revive }
  try {
    await prefs.write({ values })
  } catch {
    // Nothing landed: drop only the entries this run created.
    updateEntries(storage, fresh, () => null)
    return { status: 'failed', keys: [], wrote: false }
  }
  updateEntries(storage, touched, entry => ({ ...entry, confirmed: true }))
  return { status: 'applied', keys, wrote: true }
}

/**
 * Put back what the user had: only settings still at the override's value
 * (one the user changed while the override was on is theirs and is kept).
 * An entry whose apply write is still in flight is left for the window that
 * sees it land (status 'pending').
 * Resolves { status: 'restored' | 'nothing' | 'pending' | 'unsupported' | 'failed', restored, kept, wrote }.
 */
export async function restoreHostSettings({ bridge, storage, now = Date.now }) {
  const record = readRecord(storage)
  const entries = Object.entries(record)
  if (!entries.length) return { status: 'nothing', restored: [], kept: [], wrote: false }
  const prefs = capability(bridge)
  if (!prefs) return { status: 'unsupported', restored: [], kept: [], wrote: false }
  let snapshot
  try {
    snapshot = await prefs.read()
  } catch {
    return { status: 'failed', restored: [], kept: [], wrote: false }
  }
  const at = now()
  const values = {}
  const restoring = {}
  const dropping = {}
  const kept = []
  let pending = false
  for (const [key, entry] of entries) {
    if (valueOf(snapshot, key) === entry.applied) {
      values[key] = entry.previous // null removes: back to the default
      restoring[key] = entry.id
    } else if (entry.confirmed) {
      kept.push(key) // the user's own later choice
      dropping[key] = entry.id
    } else if (isStale(entry, at)) {
      dropping[key] = entry.id // its write never landed: nothing to undo
    } else {
      pending = true // its write may still land: keep the record
    }
  }
  const restored = Object.keys(values)
  if (restored.length) {
    try {
      await prefs.write({ values })
    } catch {
      return { status: 'failed', restored: [], kept, wrote: false }
    }
  }
  // Only now, and only the entries this run saw.
  updateEntries(storage, { ...restoring, ...dropping }, () => null)
  const status = restored.length ? 'restored' : pending ? 'pending' : 'nothing'
  return { status, restored, kept, wrote: restored.length > 0 }
}

/** True while the shared record still holds something to restore. */
export function hasHostRecord(storage) {
  return Object.keys(readRecord(storage)).length > 0
}

/**
 * Serialize on/off transitions (review round 1, P2): `request(on)` records
 * the latest wanted state and queues one `reconcile(on)` run after the runs
 * already queued; each run reads the latest wanted state when it starts, so
 * on → off while an apply is still reading ends restored (the off run waits
 * for the apply, then restores), and a late apply never lands after an off.
 * A run that wrote (or found another window's write in flight) is followed by
 * one re-check against the live state (review round 2). `request()` with no
 * argument re-checks the current wanted state (another window changed the
 * record or the preference). Resolves when the queued run is done; a failing
 * run never blocks the next.
 */
export function createHostSettingsSync(reconcile) {
  let wanted = false
  let tail = Promise.resolve()
  return function request(on) {
    if (on !== undefined) wanted = Boolean(on)
    const run = async () => {
      const result = await reconcile(wanted)
      if (result && (result.wrote || result.status === 'pending')) await reconcile(wanted)
    }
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
