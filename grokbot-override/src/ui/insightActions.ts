// Reads and writes for the profile panel's per-bot sections (batch 43:
// Triggers, Permissions, Memory), always on the bot's own REST scope
// (rosterActions.ts botScope → core/routing.js botRestScope). State is kept
// per section and per bot (`<section>|<rowKey>`), so an answer only ever
// shows under the bot it was asked for.

import { restDetail, restErrorKind } from '../core/insight.js'
import { listTriggersRequest, createTriggerRequest, deleteTriggerRequest, toggleTriggerRequest, triggerExistsMessage, triggerNameTaken, triggersFrom, turnOnWebhooksRequest } from '../core/triggers.js'
import { rowKey } from '../core/roster.js'
import { APPLIES_NOTE, applyChange, LIST_CHANGED, permissionsFrom, previewArgv, previewLine, readConfigRequest, sameList, writeAllowRequest, writeDenyRequest } from '../core/permissions.js'
import { cleanSeenStore, deleteNodeRequest, editNodeRequest, learningGraphRequest, memoryFingerprint, memoryFrom, memoryStatusRequest, nodeDetailRequest } from '../core/memory.js'
import { pluginStorage } from './app'
import { botRest, botScope, request } from './rosterActions'
import { createStore } from './store'

export type SectionState = { status: 'loading' | 'ready' | 'error'; kind?: string; detail?: string; data?: any; note?: string }

export const insight = createStore<Record<string, SectionState>>({})

export const sectionKey = (section: string, bot: any) => `${section}|${rowKey(bot)}`

function put(key: string, next: SectionState | ((prev: SectionState | undefined) => SectionState)) {
  insight.set(all => ({ ...all, [key]: typeof next === 'function' ? next(all[key]) : next }))
}

/** The bot's REST scope, or a GBO_NO_ROUTE error (no request is made). */
export function scopeFor(bot: any) {
  try {
    return botScope(bot)
  } catch (error: any) {
    const refusal = new Error(String(error?.message || error))
    ;(refusal as any).code = 'GBO_NO_ROUTE'
    throw refusal
  }
}

/** One REST call on the bot's own scope. */
export function rest(request: any) {
  return Promise.resolve(botRest(request))
}

/** Load a section: `read(scope)` resolves the section's data. A newer load
 *  of the same section wins over an older, slower answer. */
const loads = new Map<string, number>()
export async function loadSection(section: string, bot: any, read: (scope: any) => Promise<any>, beforeShow?: (data: any) => void) {
  const key = sectionKey(section, bot)
  const seq = (loads.get(key) || 0) + 1
  loads.set(key, seq)
  put(key, prev => ({ ...(prev?.data !== undefined ? { data: prev.data } : {}), status: 'loading' }))
  try {
    const data = await read(scopeFor(bot))
    if (loads.get(key) !== seq) return
    beforeShow?.(data)
    put(key, { status: 'ready', data })
  } catch (error: any) {
    if (loads.get(key) !== seq) return
    put(key, { status: 'error', kind: restErrorKind(error), detail: restDetail(error) })
  }
}

/** A short note under a section (a write's outcome), kept with its data. */
export function noteSection(section: string, bot: any, note: string) {
  put(sectionKey(section, bot), prev => ({ ...(prev || { status: 'ready' }), note }))
}

/** Forget every section (tests). */
export function resetInsight() {
  loads.clear()
  permissionQueues.clear()
  insight.set({})
}

// ── Triggers (core/triggers.js) ─────────────────────────────────────────

export const loadTriggers = (bot: any) => loadSection('triggers', bot, async scope => triggersFrom(await rest(listTriggersRequest(scope))))

/** Create a route; resolves `{ secret, url, name }` — the secret is shown
 *  once by the caller and never kept or logged here. Hermes's POST is an
 *  upsert (hermes_cli/web_routers/ops.py:209-262), so the list is read again
 *  right before it and a name already taken is refused (GBO_TRIGGER_EXISTS)
 *  without a POST: an existing route and its secret are never replaced. */
export async function createTrigger(bot: any, form: any): Promise<{ secret: string; url: string; name: string }> {
  const scope = scopeFor(bot)
  const listed = triggersFrom(await rest(listTriggersRequest(scope)))
  if (triggerNameTaken(listed.routes, form?.name)) {
    void loadTriggers(bot)
    const taken = new Error(triggerExistsMessage(form?.name))
    ;(taken as any).code = 'GBO_TRIGGER_EXISTS'
    throw taken
  }
  const answer: any = await rest(createTriggerRequest(scope, form))
  void loadTriggers(bot)
  return { secret: String(answer?.secret || ''), url: String(answer?.url || ''), name: String(answer?.name || '') }
}

export async function setTriggerEnabled(bot: any, name: string, enabled: boolean) {
  const key = sectionKey('triggers', bot)
  // Optimistic, then the server's truth.
  put(key, prev => (prev?.data ? { ...prev, data: { ...prev.data, routes: prev.data.routes.map((r: any) => (r.name === name ? { ...r, enabled } : r)) } } : (prev as SectionState)))
  try {
    await rest(toggleTriggerRequest(scopeFor(bot), name, enabled))
  } finally {
    void loadTriggers(bot)
  }
}

export async function deleteTrigger(bot: any, name: string) {
  await rest(deleteTriggerRequest(scopeFor(bot), name))
  void loadTriggers(bot)
}

export const WEBHOOKS_ON_NOTE = 'Webhooks are on in this bot’s config. Hermes was not restarted: the receiver starts the next time this bot’s gateway starts.'

/** Turn the webhook platform on in the bot's config only (never a restart). */
export async function turnOnWebhooks(bot: any) {
  await rest(turnOnWebhooksRequest(scopeFor(bot)))
  await loadTriggers(bot)
  noteSection('triggers', bot, WEBHOOKS_ON_NOTE)
}

// ── Permissions (core/permissions.js) ───────────────────────────────────

export const loadPermissions = (bot: any) => loadSection('permissions', bot, async scope => permissionsFrom(await rest(readConfigRequest(scope))))

/** Add or remove one entry (core/permissions.js: Hermes has no atomic
 *  one-entry write). The change is based on the list the section shows now
 *  (its snapshot); right before the PUT the list is read again and, when it
 *  differs from the snapshot, nothing is written, the section reloads and the
 *  change is refused with LIST_CHANGED. Changes to one bot run one at a time,
 *  so an add clicked while a removal is in flight never writes the removed
 *  entry back. */
const permissionQueues = new Map<string, Promise<unknown>>()
export function changePermission(bot: any, kind: 'allow' | 'deny', op: 'add' | 'remove', entry: string) {
  const owner = rowKey(bot)
  const shown = insight.get()[sectionKey('permissions', bot)]?.data?.[kind]
  const snapshot: null | string[] = Array.isArray(shown) ? [...shown] : null
  const run = async () => {
    const scope = scopeFor(bot)
    const fresh = permissionsFrom(await rest(readConfigRequest(scope)))
    const current = kind === 'allow' ? fresh.allow : fresh.deny
    if (current === null) throw new Error('This list is not in a form the override can edit. Use Hermes → Settings → Safety.')
    if (!snapshot || !sameList(current, snapshot)) {
      await loadPermissions(bot)
      throw new Error(LIST_CHANGED)
    }
    const next = applyChange(current, { op, entry })
    await rest(kind === 'allow' ? writeAllowRequest(scope, next) : writeDenyRequest(scope, next))
    await loadPermissions(bot)
    noteSection('permissions', bot, APPLIES_NOTE)
  }
  const result = (permissionQueues.get(owner) || Promise.resolve()).then(run)
  const tail = result.catch(() => undefined)
  permissionQueues.set(owner, tail)
  void tail.then(() => {
    if (permissionQueues.get(owner) === tail) permissionQueues.delete(owner)
  })
  return result
}

/** Hermes's own dry-run verdict on a command (never runs, prompts or saves);
 *  '' when this bot's gateway cannot say. */
export async function previewPermission(bot: any, text: string): Promise<string> {
  const scope = scopeFor(bot)
  try {
    // The same backend profile the REST writes go to (routing.js botRestScope).
    const result: any = await request(bot, 'cli.exec', { argv: previewArgv(scope.profile, text), timeout: 60 })
    if (result?.blocked) return ''
    return previewLine(result?.output)
  } catch {
    return ''
  }
}

// ── Memory (core/memory.js) ─────────────────────────────────────────────

export const MEMORY_SEEN_KEY = 'memorySeen'

export const loadMemory = (bot: any, beforeShow?: (data: any) => void) =>
  loadSection(
    'memory',
    bot,
    async scope => {
      const [graph, status] = await Promise.all([rest(learningGraphRequest(scope)), rest(memoryStatusRequest(scope)).catch(() => null)])
      return memoryFrom(graph, status)
    },
    beforeShow
  )

/** The fingerprints this bot's Memory section has shown (null: never looked). */
export function memorySeen(bot: any): null | string[] {
  const all = cleanSeenStore(pluginStorage.get<any>(MEMORY_SEEN_KEY, {}))
  return Object.prototype.hasOwnProperty.call(all, rowKey(bot)) ? all[rowKey(bot)] : null
}

export function setMemorySeen(bot: any, fingerprints: string[]) {
  const all = cleanSeenStore(pluginStorage.get<any>(MEMORY_SEEN_KEY, {}))
  pluginStorage.set(MEMORY_SEEN_KEY, cleanSeenStore({ ...all, [rowKey(bot)]: fingerprints }))
}

/** An entry's (or skill's SKILL.md) whole text, for an edit or View. */
export async function memoryNodeText(bot: any, id: string): Promise<string> {
  const answer: any = await rest(nodeDetailRequest(scopeFor(bot), id))
  return String(answer?.content ?? '')
}

/** Rewrite one entry (Hermes's memory lock; refused if it changed meanwhile).
 *  Only the edited entry is not NEW to you: its resulting fingerprint (what
 *  Hermes will digest for the saved text) joins the record. Anything else the
 *  same reload brings keeps its NEW mark (review round 2). */
export async function editMemoryEntry(bot: any, id: string, content: string, { onWritten }: { onWritten?: () => void } = {}) {
  await rest(editNodeRequest(scopeFor(bot), id, content))
  // The write landed: the caller closes its draft before the reload shows
  // the new list (so the edited row never flashes as "changed or removed").
  onWritten?.()
  const edited = await memoryFingerprint(content)
  // Recorded before the new list is shown, so the open section's reload
  // never marks the user's own edit NEW.
  await loadMemory(bot, data => {
    const seen = memorySeen(bot)
    if (!edited || seen === null) return
    if (!((data?.entries || []) as any[]).some(e => e.fingerprint === edited)) return
    if (!seen.includes(edited)) setMemorySeen(bot, [...seen, edited])
  })
}

/** Forget one entry, or archive one learned skill (restorable). */
export async function deleteMemoryNode(bot: any, id: string) {
  await rest(deleteNodeRequest(scopeFor(bot), id))
  await loadMemory(bot)
}
