// Memory (batch 43 item 6): what a bot keeps about the work and about you,
// and the skills it learned, in its profile panel. Ports request shapes and
// rules from Hermes Agent v1.0.0 (MIT, (c) Nous Research):
//
//   - Storage: `<profile home>/memories/MEMORY.md` ("about the work") and
//     `USER.md` ("about you"), entries joined by "\n§\n"
//     (tools/memory_tool_store.py ENTRY_DELIMITER), written only by
//     MemoryStore under its cross-process lock with its threat scan.
//   - Read: GET /api/learning/graph (hermes_cli/web_routers/status.py:902,
//     agent/learning_graph.py build_learning_graph): `memory` cards parsed by
//     MemoryStore's own reader ({source: 'memory' | 'profile', title, body ≤
//     1200 chars, fingerprint = sha256(entry)[:12]}) and nodes; a memory
//     node's id is `memory:<source>:<index>:<fingerprint>`; skill nodes carry
//     createdBy ('agent' = the bot made it, curator-managed; 'learn' = taught
//     with /learn), state and useCount.
//   - Full text: GET /api/learning/node?id= (the edit prefill stock uses,
//     apps/desktop/src/api/skills.ts getLearningNode).
//   - Edit: PUT /api/learning/node {content, id}; delete: DELETE
//     /api/learning/node {id} (api/skills.ts editLearningNode /
//     deleteLearningNode). For a memory both go through MemoryStore._mutate
//     (agent/learning_mutations.py _mutate_memory: the memory tool's lock,
//     the id re-resolved inside it, a target gone meanwhile refused); a skill
//     is ARCHIVED, restorable with `hermes curator restore <name>` (stock's
//     learning/archive-skill-confirm-dialog.tsx copy).
//   - Provider: GET /api/memory → {active, providers, builtin_files}
//     (hermes_cli/web_routers/ops.py:518); a non-empty `active` is an
//     external provider (Mem0, Honcho, …), managed there.
//
// NEW marks: the override keeps, per bot, the fingerprints it has shown
// (Hermes's own 12-hex digests; never any memory text) in its plugin storage.

export const SOURCE_LABELS = Object.freeze({ memory: 'About the work', profile: 'About you' })
export const ARCHIVE_SKILL_DESCRIPTION = 'The skill is archived and can be restored with `hermes curator restore`.'

function scoped(scope, request) {
  return { ...(scope?.connectionId ? { connectionId: scope.connectionId } : {}), profile: scope.profile, priority: 'foreground', ...request }
}

export const memoryStatusRequest = scope => scoped(scope, { path: '/api/memory' })
export const learningGraphRequest = scope => scoped(scope, { path: '/api/learning/graph' })
export const nodeDetailRequest = (scope, id) => scoped(scope, { path: `/api/learning/node?id=${encodeURIComponent(id)}` })
export const editNodeRequest = (scope, id, content) => scoped(scope, { path: '/api/learning/node', method: 'PUT', body: { content, id } })
export const deleteNodeRequest = (scope, id) => scoped(scope, { path: '/api/learning/node', method: 'DELETE', body: { id } })

/** A memory node id's fingerprint (`memory:<source>:<index>:<fingerprint>`). */
export function fingerprintOf(id) {
  const parts = String(id || '').split(':')
  return parts.length >= 4 && parts[0] === 'memory' ? parts[parts.length - 1] : ''
}

/** Hermes's fingerprint of an entry's text: sha256(entry.strip())[:12]
 *  (agent/learning_graph.py memory_fingerprint). '' where WebCrypto is
 *  missing. */
export async function memoryFingerprint(text) {
  try {
    const subtle = globalThis.crypto?.subtle
    if (!subtle) return ''
    const digest = await subtle.digest('SHA-256', new TextEncoder().encode(String(text ?? '').trim()))
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 12)
  } catch {
    return ''
  }
}

/** Plain sentences: markdown marks and runs of whitespace dropped. */
export function plainText(text) {
  return String(text || '')
    .replace(/^#+\s*/gm, '')
    .replace(/(\*\*|__|`)/g, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The section's view of the graph + provider answers. */
export function memoryFrom(graph, status) {
  const cards = Array.isArray(graph?.memory) ? graph.memory : []
  const nodes = Array.isArray(graph?.nodes) ? graph.nodes : []
  const memoryNodes = nodes.filter(node => node?.kind === 'memory')
  const seenKeys = new Map()
  const entries = memoryNodes.map((node, i) => {
    const fingerprint = fingerprintOf(node.id)
    const card = cards.find(c => c?.fingerprint === fingerprint && c?.source === node.memorySource) || cards[i] || {}
    const source = node.memorySource === 'profile' ? 'profile' : 'memory'
    // `key`: the row's identity across reloads (review round 2): what the
    // entry says, never where it sits; `id` is Hermes's current positional
    // id, used only for the request.
    const base = `${source}:${fingerprint || `at${i}`}`
    const n = seenKeys.get(base) || 0
    seenKeys.set(base, n + 1)
    const key = n ? `${base}#${n}` : base
    return { id: String(node.id), key, source, fingerprint, text: plainText(card.body || node.label || ''), cut: String(card.body || '').length >= 1200 }
  })
  const skills = nodes
    .filter(node => node?.kind === 'skill' && (node.createdBy === 'agent' || node.createdBy === 'learn') && node.state !== 'archived')
    .map(node => ({ id: String(node.id), name: String(node.label || node.id), by: node.createdBy, uses: Number(node.useCount) || 0, state: String(node.state || 'active') }))
  const provider = String(status?.active || '').trim()
  return { entries, skills, provider, providerLabel: providerName(provider, status) }
}

function providerName(id, status) {
  if (!id) return ''
  const row = Array.isArray(status?.providers) ? status.providers.find(p => p?.name === id) : null
  const label = String(row?.label || row?.display_name || '').trim()
  return label || id.charAt(0).toUpperCase() + id.slice(1)
}

/** Fingerprints shown NEW: not in what this bot's section showed before.
 *  No record yet (the first look): nothing is NEW, the record starts now. */
export function newFingerprints(entries, seen) {
  if (!Array.isArray(seen)) return new Set()
  const known = new Set(seen)
  return new Set((entries || []).map(e => e.fingerprint).filter(f => f && !known.has(f)))
}

/** The record after a look: everything shown now (bounded). */
export function seenAfter(entries, seen = []) {
  const all = new Set([...(Array.isArray(seen) ? seen : []), ...(entries || []).map(e => e.fingerprint).filter(Boolean)])
  return [...all].slice(-500)
}

/** Storage shape: { [botKey]: [fingerprint, …] }; only 12-hex digests. */
export function cleanSeenStore(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [key, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) continue
    const prints = list.filter(item => typeof item === 'string' && /^[0-9a-f]{6,64}$/.test(item))
    out[key] = prints.slice(-500)
  }
  return out
}
