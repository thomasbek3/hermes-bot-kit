// Shared plumbing for the profile panel's per-bot sections (batch 43:
// Triggers, Permissions, Memory). Every read and write rides the bot's own
// REST scope (core/routing.js botRestScope: its connection and backend
// profile), the way cron already does. A bot whose route is unknown refuses
// before any request is made; one whose machine does not answer shows "can't
// reach this bot", never another machine's data.
//
// Errors from the desktop REST bridge (`window.hermesDesktop.api`) are
// `Error("<status>: <body>")` (apps/desktop/electron/main.ts hermes:api and
// electron/api-expected-404.ts keep the `404: <body>` form), so the status is
// read off the message.

// The classification itself lives with every other one (core/outcomes.js:
// restStatus / restDetail / restErrorKind); this module only words it.
export { restDetail, restErrorKind, restStatus } from './outcomes.js'

/** The line a section shows for a failed read. */
export function reachLine(kind, detail = '') {
  if (kind === 'no-route' || kind === 'unreachable') return 'Can’t reach this bot right now, so nothing from another machine is shown.'
  if (kind === 'refused') return detail || 'This bot’s Hermes refused the request.'
  return ''
}

/** Seen-state keys never hold content: a short, stable hash of a string
 *  (FNV-1a, 32-bit, hex). */
export function textHash(text) {
  let h = 0x811c9dc5
  const value = String(text ?? '')
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}
