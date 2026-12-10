// Inbound activity on bots whose chat is not on screen (PARITY R16 unread
// dot, R17 activity toasts). Port of hermes-bots/roster-actions.ts
// `trackInboundActivity` (:55-133) with data.ts `botActivitySession`
// (:1755-1774) and row-helpers.ts `botCanonicalSessionId` (:70-80)
// (Hermes Agent, MIT, (c) Nous Research, 2bd378ed1b).
//
// Every roster refresh: a bot whose activity watermark (`last_active` of its
// Bot Chat or newest session) moved while its chat is not the one on screen
// is marked unread in core's own unread store (the same id the row's
// SessionStatusDot reads), and, when the user turned activity toasts on in
// Bot Mode, toasts once per distinct preview. The first refresh only seeds the
// watermarks, so history is never replayed. Hidden bots are marked but never
// toast. The bot on screen is refreshed and read instead of marked.

import { rowKey } from './roster.js'
import { isSilenceReply } from './silence.js'

export function botActivitySession(bot) {
  const preferred = bot?.canonical_session
  const last = bot?.last_session
  if (!preferred || !last) return preferred || last || null
  return (preferred.last_active || 0) >= (last.last_active || 0) ? preferred : last
}

export function botCanonicalSessionId(bot) {
  return bot?.canonical_session?.resolved_id ?? bot?.canonical_session?.id ?? null
}

/** Bot Chat session ids that more than one roster row carries (spec 139).
 *  Hermes Desktop keys its session state (running, needs-input, unread) by
 *  the bare session id, with no connection. Two agents on different machines
 *  can carry the very same Bot Chat id (seen 2026-12-10: Phoenix Ads and
 *  PaverTurf Meta Ads, both `local-12151cc8…`), so that state is shared: one
 *  bot running lights the other's avatar too, which reads as a dot that
 *  never clears. Rows whose id is in this set must not draw Hermes's
 *  bare-id cue. Memoised per rows array (the roster replaces it on change). */
const sharedIdsCache = new WeakMap()
export function sharedBotChatIds(rows) {
  if (!Array.isArray(rows)) return new Set()
  const hit = sharedIdsCache.get(rows)
  if (hit) return hit
  const owners = new Map()
  const shared = new Set()
  for (const bot of rows) {
    const key = rowKey(bot)
    const cs = bot?.canonical_session
    for (const raw of [cs?.id, cs?.resolved_id]) {
      const id = String(raw || '').trim()
      if (!id) continue
      const prev = owners.get(id)
      if (prev === undefined) owners.set(id, key)
      else if (prev !== key) shared.add(id)
    }
  }
  sharedIdsCache.set(rows, shared)
  return shared
}

/** True iff the bot's Bot Chat id (either form) is carried by another row. */
export function botChatIdShared(bot, rows) {
  const shared = sharedBotChatIds(rows)
  if (!shared.size) return false
  const cs = bot?.canonical_session
  return [cs?.id, cs?.resolved_id].some(raw => shared.has(String(raw || '').trim()))
}

/**
 * deps: { selectedKey(): string, isHidden(bot): boolean, label(bot): string,
 *         markUnread(sessionId, profile), toastsEnabled(): boolean,
 *         notify({kind,title,message}), refreshOpen(bot), readOpen(bot) }
 */
export function createActivityTracker(deps) {
  const watermarks = new Map()
  const lastToasted = new Map()
  let seeded = false

  function track(roster) {
    const list = Array.isArray(roster) ? roster : []
    // An empty roster on cold start (before the stock cache or profiles.list
    // answers) has nothing to seed; consuming `seeded` here would make the
    // first real roster mark every historical bot unread (#39).
    if (!list.length) return
    const seeding = !seeded
    seeded = true
    for (const bot of list) {
      const key = rowKey(bot)
      const activity = botActivitySession(bot)
      const ts = Number(activity?.last_active || 0)
      const seen = watermarks.has(key)
      const prev = seen ? watermarks.get(key) : 0
      watermarks.set(key, Math.max(prev, ts))
      if (seeding || !seen || ts <= prev) {
        lastToasted.set(key, String(activity?.preview || '').trim())
        continue
      }
      if (deps.selectedKey() === key) {
        // On screen: nothing is unread. Read it again, so a dot core lit
        // for it meanwhile (its own list refresh) clears too (#35).
        deps.readOpen?.(bot)
        deps.refreshOpen?.(bot)
        continue
      }
      // The newest message is the bot's silence sentinel: it chose not to
      // reply, so nothing is unread and nothing toasts.
      if (isSilenceReply(String(activity?.preview || ''))) continue
      const canonical = botCanonicalSessionId(bot)
      if (canonical) deps.markUnread?.(canonical, bot.name)
      if (deps.isHidden?.(bot)) continue
      const preview = String(activity?.preview || '').trim()
      if (lastToasted.get(key) === preview) continue
      lastToasted.set(key, preview)
      if (deps.toastsEnabled?.()) {
        const label = deps.label ? deps.label(bot) : String(bot.name)
        const inbound = /^Message from/i.test(preview)
        deps.notify?.({
          kind: 'info',
          title: inbound ? `🤖 New message for ${label}` : `${label} has new activity`,
          message: preview.slice(0, 140) || 'Open the chat to see it.'
        })
      }
    }
  }

  /** Forget the watermarks: the next refresh seeds again (used after stock
   *  Bot Mode was on screen, whose own tracker covered that time). */
  function reseed() {
    seeded = false
    watermarks.clear()
    lastToasted.clear()
  }

  return { track, reseed }
}
