// Reads and writes for the profile panel's per-bot sections (batch 43:
// Triggers, Permissions, Memory), always on the bot's own REST scope
// (rosterActions.ts botScope → core/routing.js botRestScope). State is kept
// per section and per bot (`<section>|<rowKey>`), so an answer only ever
// shows under the bot it was asked for.

import { restDetail, restErrorKind } from '../core/insight.js'
import { listTriggersRequest, createTriggerRequest, deleteTriggerRequest, toggleTriggerRequest, triggersFrom, turnOnWebhooksRequest } from '../core/triggers.js'
import { rowKey } from '../core/roster.js'
import { APPLIES_NOTE, applyChange, permissionsFrom, previewArgv, previewLine, readConfigRequest, writeAllowRequest, writeDenyRequest } from '../core/permissions.js'
import { cleanSeenStore, deleteNodeRequest, editNodeRequest, learningGraphRequest, memoryFrom, memoryStatusRequest, nodeDetailRequest } from '../core/memory.js'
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
export async function loadSection(section: string, bot: any, read: (scope: any) => Promise<any>) {
  const key = sectionKey(section, bot)
  const seq = (loads.get(key) || 0) + 1
  loads.set(key, seq)
  put(key, prev => ({ ...(prev?.data !== undefined ? { data: prev.data } : {}), status: 'loading' }))
  try {
    const data = await read(scopeFor(bot))
    if (loads.get(key) !== seq) return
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
  insight.set({})
}

// ── Triggers (core/triggers.js) ─────────────────────────────────────────

export const loadTriggers = (bot: any) => loadSection('triggers', bot, async scope => triggersFrom(await rest(listTriggersRequest(scope))))

/** Create a route; resolves `{ secret, url, name }` — the secret is shown
 *  once by the caller and never kept or logged here. */
export async function createTrigger(bot: any, form: any): Promise<{ secret: string; url: string; name: string }> {
  const answer: any = await rest(createTriggerRequest(scopeFor(bot), form))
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

/** Add or remove one entry: re-read the list, apply the one change to what
 *  is on disk now, write that list back (PUT /api/config replaces a list). */
export async function changePermission(bot: any, kind: 'allow' | 'deny', op: 'add' | 'remove', entry: string) {
  const scope = scopeFor(bot)
  const fresh = permissionsFrom(await rest(readConfigRequest(scope)))
  const current = kind === 'allow' ? fresh.allow : fresh.deny
  if (current === null) throw new Error('This list is not in a form the override can edit. Use Hermes → Settings → Safety.')
  const next = applyChange(current, { op, entry })
  await rest(kind === 'allow' ? writeAllowRequest(scope, next) : writeDenyRequest(scope, next))
  await loadPermissions(bot)
  noteSection('permissions', bot, APPLIES_NOTE)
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

export const loadMemory = (bot: any) =>
  loadSection('memory', bot, async scope => {
    const [graph, status] = await Promise.all([rest(learningGraphRequest(scope)), rest(memoryStatusRequest(scope)).catch(() => null)])
    return memoryFrom(graph, status)
  })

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
 *  The edited entry is not NEW to you: its new fingerprint joins the record. */
export async function editMemoryEntry(bot: any, id: string, content: string) {
  const before = new Set(((insight.get()[sectionKey('memory', bot)]?.data?.entries || []) as any[]).map(e => e.fingerprint))
  await rest(editNodeRequest(scopeFor(bot), id, content))
  await loadMemory(bot)
  const after: any[] = insight.get()[sectionKey('memory', bot)]?.data?.entries || []
  const seen = memorySeen(bot) || []
  setMemorySeen(bot, [...seen, ...after.map(e => e.fingerprint).filter(f => !before.has(f))])
}

/** Forget one entry, or archive one learned skill (restorable). */
export async function deleteMemoryNode(bot: any, id: string) {
  await rest(deleteNodeRequest(scopeFor(bot), id))
  await loadMemory(bot)
}
