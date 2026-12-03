// "Waiting for…" on roster rows (idea from dantemoon1/hermes-bot, MIT,
// RosterModel.swift waitingText / rowPreview / lookForQuestions; re-implemented).
//
// A bot blocked on the person says so in its row instead of its last message:
//  - The OPEN chat knows exactly what it waits for (session.js state): a
//    pending approval card, or the waiting request (clarify, sudo, secret,
//    vault, connection), so its row reads "Waiting for approval" / "…for your
//    answer" / "…for a secret" / "…for a password" / "Waiting to connect".
//  - Chats that are NOT open are found by a read-only `session.active_list` on
//    the bot's own route, in the existing per-connection background pass
//    (core/backgroundPolls.js: one lane per connection, backed off while slow
//    or failing, paused while the window is hidden; no new tight poll). Hermes
//    reports such a session as `status: 'waiting'` (tui_gateway/
//    session_registry.py _session_live_status; gateway/session_active_list.py
//    _status) but not what it waits for, so those rows read "Waiting for you".
//    Each pass asks about at most WAITING_MAX_PER_PASS bots: at least one slot
//    goes to bots not known to be waiting (so a bot that starts waiting is
//    found even while others stay waiting: each is reached within as many
//    passes as there are such bots), the other slots to the waiting ones (so
//    an answer given anywhere clears soon); each group takes turns through
//    its own round-robin cursor.
//    A gateway that does not serve the method is not asked again.
// The amber needs-input dot is Hermes's own (SessionStatusDot) and unchanged.

import { botCanonicalSessionId } from './activity.js'
import { looksUnsupported } from './outcomes.js'

export const WAITING_POLL_MS = 45_000
export const WAITING_MAX_PER_PASS = 3
export const WAITING_UNKNOWN_TEXT = 'Waiting for you'

const TEXTS = {
  approval: 'Waiting for approval',
  clarify: 'Waiting for your answer',
  secret: 'Waiting for a secret',
  sudo: 'Waiting for a password',
  'vault-unlock': 'Waiting for a password',
  'vault-login': 'Waiting for a password',
  'vault-code': 'Waiting for your answer',
  connection: 'Waiting to connect'
}

/** The row text for what a bot waits on ('' for nothing). */
export function waitingText(kind) {
  if (!kind) return ''
  return TEXTS[kind] || WAITING_UNKNOWN_TEXT
}

/** What an open chat (a session.js controller state) waits on the person
 *  for: 'approval', the waiting request's kind, or ''. A settled connection
 *  request is not waiting. */
export function openChatWaitingKind(state) {
  const chat = state?.chat
  if (!chat) return ''
  if (Array.isArray(chat.items) && chat.items.some(item => item?.kind === 'approval' && item.status === 'pending')) return 'approval'
  const waiting = chat.waiting
  if (!waiting || !waiting.kind) return ''
  if (waiting.kind === 'connection' && waiting.settled) return ''
  return String(waiting.kind)
}

/** The ids a bot's Bot Chat may be listed under (registry row and lineage tip). */
export function botChatIds(bot) {
  const ids = new Set()
  for (const id of [bot?.canonical_session?.id, bot?.canonical_session?.resolved_id, botCanonicalSessionId(bot)]) {
    if (id) ids.add(String(id))
  }
  return ids
}

/** The listed row for one of these ids, or null. */
function listedRow(sessions, ids) {
  for (const row of sessions) {
    if (ids.has(String(row?.session_key || '')) || ids.has(String(row?.id || ''))) return row
  }
  return null
}

/**
 * deps: { keyOf(bot): string, request(bot): Promise<{ sessions }>,
 *         set(next: Record<key, { since }>): void, now?(): number }
 *
 * pass(lane, bots, live) -> Promise<boolean>: one background run on a lane
 *   (false = a failure, so the lane backs off). `bots` are that lane's rows
 *   that may be asked (not the open chat's, available sources, with a chat).
 * forget(key): the open chat took over this bot (its own state is the truth).
 * prune(keys): rows that are gone.
 */
export function createWaitingTracker(deps) {
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now()
  let entries = {}
  // lane -> { waiting, rest }: where each group's turn starts next pass.
  const cursors = new Map()
  const unsupported = new Set()

  const publish = next => {
    entries = next
    deps.set(entries)
  }
  const mark = (key, waiting) => {
    if (waiting && !entries[key]) publish({ ...entries, [key]: { since: now() } })
    else if (!waiting && entries[key]) {
      const next = { ...entries }
      delete next[key]
      publish(next)
    }
  }

  /** Which of a lane's bots to ask this pass: up to WAITING_MAX_PER_PASS,
   *  at least one of them (when there is one) a bot not known to be waiting;
   *  each group in turn, starting after the bot it last asked (by key, so a
   *  bot moving between the groups never makes the other one skip). */
  function pick(lane, bots) {
    const keys = bots.map(bot => deps.keyOf(bot))
    const waiting = []
    const rest = []
    bots.forEach((bot, i) => (entries[keys[i]] ? waiting : rest).push(i))
    const cursor = cursors.get(lane) || { waiting: '', rest: '' }
    const reserved = rest.length ? 1 : 0
    const waitingCount = Math.min(waiting.length, WAITING_MAX_PER_PASS - reserved)
    const restCount = Math.min(rest.length, WAITING_MAX_PER_PASS - waitingCount)
    /** `count` of a group's positions, starting after the one keyed `last`
     *  in the lane's order (from the top when it is gone). */
    const take = (group, last, count) => {
      if (!count) return []
      const lastAt = keys.indexOf(last)
      let start = lastAt < 0 ? 0 : group.findIndex(i => i > lastAt)
      if (start < 0) start = 0
      return Array.from({ length: count }, (_, n) => group[(start + n) % group.length])
    }
    const fromWaiting = take(waiting, cursor.waiting, waitingCount)
    const fromRest = take(rest, cursor.rest, restCount)
    cursors.set(lane, {
      waiting: fromWaiting.length ? keys[fromWaiting[fromWaiting.length - 1]] : cursor.waiting,
      rest: fromRest.length ? keys[fromRest[fromRest.length - 1]] : cursor.rest
    })
    return [...fromWaiting, ...fromRest].map(i => bots[i])
  }

  async function pass(lane, bots, live = () => true) {
    if (unsupported.has(lane)) return true
    const eligible = (Array.isArray(bots) ? bots : []).filter(bot => botChatIds(bot).size > 0)
    let ok = true
    const answered = new Set()
    for (const bot of pick(lane, eligible)) {
      const key = deps.keyOf(bot)
      if (answered.has(key)) continue
      if (!live()) return ok
      let res
      try {
        res = await deps.request(bot)
      } catch (error) {
        if (looksUnsupported(error)) {
          unsupported.add(lane)
          for (const other of eligible) mark(deps.keyOf(other), false)
          return true
        }
        ok = false // unknown: keep what the row says, back off
        continue
      }
      if (!live()) return ok
      if (!Array.isArray(res?.sessions)) {
        ok = false
        continue
      }
      // The asked bot: listed waiting, or not. Others the same answer lists
      // (a gateway that lists every profile's sessions) are settled too.
      for (const other of eligible) {
        const otherKey = deps.keyOf(other)
        const row = listedRow(res.sessions, botChatIds(other))
        if (otherKey !== key && !row) continue
        answered.add(otherKey)
        mark(otherKey, String(row?.status || '') === 'waiting')
      }
    }
    return ok
  }

  return {
    pass,
    get: () => entries,
    forget: key => mark(key, false),
    prune(keys) {
      const keep = new Set(keys)
      const stale = Object.keys(entries).filter(key => !keep.has(key))
      if (!stale.length) return
      const next = { ...entries }
      for (const key of stale) delete next[key]
      publish(next)
    },
    reset() {
      cursors.clear()
      unsupported.clear()
      if (Object.keys(entries).length) publish({})
    }
  }
}
