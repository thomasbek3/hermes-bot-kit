// Approval cards: one card per gateway approval queue entry, keyed by the
// queue's own `request_id` (canonical gateways name it `prompt_id`).
//
// Sources, all normalised by approvalFromPayload:
//  - `session.resume` snapshot `pending_approval`
//  - `approval.pending` (read-only RPC) `approvals[]`
//  - the canonical `approval.request` event payload
// The answer is `approval.respond { session_id, request_id, choice }`, the
// same call Bot Mode's group rooms make.

export const APPROVAL_RESPOND_TIMEOUT_MS = 300_000

export const CHOICE_LABELS = {
  once: 'Allow once',
  session: 'Allow this session',
  always: 'Always allow',
  deny: 'Deny'
}

export function approvalChoices(payload) {
  if (Array.isArray(payload?.choices)) {
    const choices = payload.choices.filter(choice => typeof choice === 'string' && choice)
    if (choices.length) return choices
  }
  const choices = ['once']
  if (!payload?.smart_denied && payload?.allow_session !== false) {
    choices.push('session')
    if (payload?.allow_permanent !== false) choices.push('always')
  }
  return [...choices, 'deny']
}

// What the request asks about (Hermes v0.23.4+, tui_gateway/contracts/server_requests.py
// ApprovalRequestParams). `kind` absent or unknown = a command, so an older or newer gateway
// never gets a blank card. `access` = a sandbox wants a folder (`path`, `access` read or
// read_write); `network` = a sandbox wants a site (`host`, optional display `label`). `risk` is
// one short line under the folder or site. `schedule` / `schedule_edit` = a model-made cron job
// (NousResearch/hermes-agent#158289, not merged yet): the job is in `description`.
export const APPROVAL_KINDS = Object.freeze(['command', 'access', 'network', 'schedule', 'schedule_edit'])

// Characters that hide or fake text (controls, format and bidi marks, line and paragraph
// separators, default-ignorables, the blank braille cell): shown as an escape, as stock
// Desktop does (apps/desktop/src/store/prompts.ts HIDDEN_CHARS / escapeHiddenChar).
const HIDDEN_CHARS = /[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/gu
// In a name, a space separator other than U+0020 (drawn like a space) and U+2423 (the mark
// used for a leading or trailing space) are escaped too.
const LOOKALIKE_SPACES = /(?! )[\p{Zs}\u2423]/gu

export function escapeHiddenChar(char) {
  const code = char.codePointAt(0) ?? 0
  const hex = code.toString(16)
  return code < 0x100 ? `\\x${hex.padStart(2, '0')}` : code < 0x10000 ? `\\u${hex.padStart(4, '0')}` : `\\U${hex.padStart(8, '0')}`
}

/** A folder, host or label as the card shows it; white space only = no name. */
export function nameText(value) {
  if (typeof value !== 'string' || !value.trim()) return ''
  return value
    .replace(HIDDEN_CHARS, escapeHiddenChar)
    .replace(LOOKALIKE_SPACES, escapeHiddenChar)
    .replace(/^ +| +$/g, spaces => '\u2423'.repeat(spaces.length))
}

/** One sentence from the sender (the risk line): trimmed, hidden characters made visible. */
export const wireText = value => (typeof value === 'string' && value.trim() ? value.trim().replace(HIDDEN_CHARS, escapeHiddenChar) : '')

export function approvalKindFields(payload) {
  const kind = APPROVAL_KINDS.includes(payload?.kind) ? payload.kind : 'command'
  const risk = wireText(payload?.risk)
  const fields = { approvalKind: kind, ...(risk ? { risk } : {}) }
  if (kind === 'access') {
    const path = nameText(payload.path)
    const access = payload.access === 'read' || payload.access === 'read_write' ? payload.access : ''
    return path ? { ...fields, target: { path, ...(access ? { access } : {}) } } : fields
  }
  if (kind === 'network') {
    const host = nameText(payload.host)
    const label = nameText(payload.label)
    return host ? { ...fields, target: { host, ...(label && label !== host ? { label } : {}) } } : fields
  }
  return fields
}

/** A folder or site request that names no folder or site: the card offers Deny only
 *  (stock Desktop refuses such a request; this screen cannot answer with an error). */
export const approvalNamesNothing = approval =>
  (approval?.approvalKind === 'access' || approval?.approvalKind === 'network') && !approval.target

const isSandboxKind = kind => kind === 'access' || kind === 'network'

export function approvalFromPayload(payload) {
  if (!payload || typeof payload !== 'object') return null
  const requestId = String(payload.request_id || payload.prompt_id || '').trim()
  const command = typeof payload.command === 'string' ? payload.command : ''
  const description = typeof payload.description === 'string' ? payload.description : ''
  const kindFields = approvalKindFields(payload)
  if (!requestId && !command && !description && !kindFields.target) return null
  let choices = approvalChoices(payload)
  // Stock Desktop's folder and site card: Allow (until the sandbox is switched off), Always
  // allow, Deny. "This session" means nothing to a sandbox grant.
  if (isSandboxKind(kindFields.approvalKind)) choices = choices.filter(choice => choice !== 'session')
  if (approvalNamesNothing(kindFields)) choices = ['deny']
  return {
    requestId,
    command,
    description: description || (kindFields.approvalKind === 'command' ? 'dangerous command' : ''),
    choices,
    toolName: typeof payload.tool_name === 'string' ? payload.tool_name : '',
    ...kindFields
  }
}

const KIND_TITLES = {
  command: 'May I run this?',
  access: 'Folder access needed',
  network: 'Website access needed',
  schedule: 'Schedule this job?',
  schedule_edit: 'Change this job?'
}

/** The card's heading for an approval item. */
export const approvalTitle = approval => KIND_TITLES[approval?.approvalKind] || KIND_TITLES.command

/** A button or outcome label: folder and site cards say "Allow" for `once`. */
export function choiceLabel(approval, choice) {
  if (choice === 'once' && approval?.approvalKind && approval.approvalKind !== 'command') return 'Allow'
  return CHOICE_LABELS[choice] || choice
}

/** "Read only" / "Read and write" for a folder card. */
export const accessLevelLabel = access => (access === 'read_write' ? 'Read and write' : access === 'read' ? 'Read only' : '')

const approvalItemId = approval => `approval:${approval.requestId || approval.command}`

/** Add a pending card, or refresh an existing one in place. Every caller is
 *  an authoritative "this request is waiting" source (event, snapshot, fresh
 *  queue read), so a card this screen only INFERRED was answered elsewhere
 *  ('resolved', from an earlier queue read) comes back to life. Cards this
 *  screen answered, is answering, or saw cancelled/settled stay as they are. */
export function upsertApproval(items, approval, now = Date.now()) {
  const id = approvalItemId(approval)
  const existing = items.find(item => item.id === id)
  if (existing) {
    if (existing.status === 'resolved' && !existing.settled) {
      return items.map(item => (item.id === id ? { ...item, ...approval, status: 'pending', error: undefined } : item))
    }
    if (existing.status !== 'pending') return items
    return items.map(item => (item.id === id ? { ...item, ...approval } : item))
  }
  return [...items, { kind: 'approval', id, at: now, status: 'pending', ...approval }]
}

export function setApprovalStatus(items, requestId, patch) {
  return items.map(item => (item.kind === 'approval' && item.requestId === requestId ? { ...item, ...patch } : item))
}

/** A folder or site card still waiting. The sandbox, not the agent loop, waits on its answer,
 *  so it can outlive the turn that raised it (stock Desktop keeps it while `approval.pending`
 *  lists it). */
export const isPendingSandboxApproval = item =>
  item?.kind === 'approval' && item.status === 'pending' && (item.approvalKind === 'access' || item.approvalKind === 'network')

export const hasPendingSandboxApproval = items => items.some(isPendingSandboxApproval)

/** The turn ended: close its pending cards, except folder and site cards (they stay while the
 *  gateway's `approval.pending` lists them). */
export function endTurnApprovals(items, reason = 'turn ended') {
  return items.map(item =>
    item.kind === 'approval' && item.status === 'pending' && !isPendingSandboxApproval(item) ? { ...item, status: 'cancelled', reason } : item
  )
}

/** The gateway dropped these (interrupt, reap, teardown). */
export function cancelApprovals(items, requestIds, reason = 'cancelled') {
  const ids = new Set(requestIds)
  return items.map(item =>
    item.kind === 'approval' && item.status === 'pending' && (ids.size === 0 || ids.has(item.requestId))
      ? { ...item, status: 'cancelled', reason }
      : item
  )
}

/** Reconcile with an authoritative pending list: new entries become cards;
 *  pending cards the gateway no longer lists were answered elsewhere. */
export function reconcilePending(items, pendingPayloads, now = Date.now()) {
  const pending = (Array.isArray(pendingPayloads) ? pendingPayloads : []).map(approvalFromPayload).filter(Boolean)
  const live = new Set(pending.map(approval => approval.requestId))
  let next = items.map(item =>
    item.kind === 'approval' && item.status === 'pending' && item.requestId && !live.has(item.requestId)
      ? { ...item, status: 'resolved' }
      : item
  )
  for (const approval of pending) next = upsertApproval(next, approval, now)
  return next
}

/** The gateway settled these (canonical `approval.settled`): final. */
export function settleApprovals(items, requestIds) {
  const ids = new Set(requestIds.map(String))
  return items.map(item =>
    item.kind === 'approval' && item.status === 'pending' && ids.has(item.requestId) ? { ...item, status: 'resolved', settled: true } : item
  )
}

/** `approval.respond` answered without unblocking anything (`resolved: 0`, or
 *  a canonical `already_resolved`): the request had already ended. */
export function respondResolvedNothing(result) {
  if (!result || typeof result !== 'object') return false
  if (result.status === 'already_resolved') return true
  return typeof result.resolved === 'number' && result.resolved <= 0
}

export function hasPendingApproval(items) {
  return items.some(item => item.kind === 'approval' && item.status === 'pending')
}
