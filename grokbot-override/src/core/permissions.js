// Permissions (batch 43 item 10): a bot's two standing command lists, in
// plain English, from Hermes Agent v1.0.0 (MIT, (c) Nous Research):
//
//   - `command_allowlist` ("Allowed without asking"): a list of strings, each
//     either a dangerous-pattern name an "Always" approval saved (e.g.
//     `recursive delete`, approval/detection/patterns.py DANGEROUS_PATTERNS
//     descriptions) or command text, possibly a shell glob like `podman *`
//     (approval/floors.py _matching_permanent_allowlist_entry: exact text or
//     fnmatchcase). Hermes re-reads it from config.yaml on every check
//     (approval/gate.py _sync_permanent_from_disk), so an edit applies to the
//     bot's next command: no reload, no restart.
//   - `approvals.deny` ("Always blocked"): case-insensitive fnmatch globs
//     against terminal commands; a match blocks even under --yolo / mode off
//     (hermes_cli/config_defaults.py:1632-1634, approval/floors.py
//     _match_user_deny_rule). Read from config on each command too.
//   - Labels follow Hermes's own provenance wording (approval/provenance.py
//     _SCOPE_PHRASES: "an 'always' approval the user saved earlier", "the
//     command_allowlist entry `<rule>`"); the raw entry is in the tooltip.
//   - Reads and writes use the config REST stock's Settings page uses
//     (apps/desktop/src/api/config.ts getHermesConfig / saveHermesConfig:
//     GET /api/config, PUT /api/config {config}, which deep-merges under
//     Hermes's config lock and replaces a list it is sent:
//     hermes_cli/web_routers/config_env.py update_config, config.py
//     _deep_merge), on the bot's own REST scope.
//   - Hermes v1.0.0 has no way to add or remove ONE entry under its config
//     lock from outside: PUT /api/config locks only its own merge
//     (config_env.py:193, CONFIG_MUTATION_LOCK) and replaces the list it is
//     sent; `hermes config set` replaces a whole value
//     (hermes_cli/subcommands/config.py:27, config.py:3122 set_config_value);
//     approval/gate.py:575 save_permanent_allowlist only adds and is not
//     reachable remotely (`hermes approvals suggest --apply` adds mined
//     proposals only, approvals_suggest.py:341). So a change is optimistic:
//     it is based on the list the user saw, re-reads the list right before
//     the PUT and is refused ("This list changed, reloaded — try again") when
//     the list on disk differs from that snapshot; edits to one bot run one
//     at a time. A removal is never undone by a later add: the add's
//     snapshot still holds the removed entry, so it is refused. The window
//     left is the re-read → PUT round trip (PARITY.md B6).
//   - The add preview asks Hermes itself: `hermes approvals test --json --
//     <text>` (hermes_cli/approvals_test.py), a dry run that never runs,
//     prompts or saves, through the gateway's `cli.exec` on the bot's route.

const GLOB = /[*?[]/
// A Hermes pattern name reads as words (letters, spaces, a parenthesis or
// slash-free punctuation), never as a command with flags, paths or operators.
const PATTERN_NAME = /^[a-z][a-z' ]*[a-z)]$|^[a-z][a-z' ]* \([a-z' -]+\)$/i

function scoped(scope, request) {
  return { ...(scope?.connectionId ? { connectionId: scope.connectionId } : {}), profile: scope.profile, priority: 'foreground', ...request }
}

export const readConfigRequest = scope => scoped(scope, { path: '/api/config' })
export const writeAllowRequest = (scope, list) => scoped(scope, { path: '/api/config', method: 'PUT', body: { config: { command_allowlist: list } } })
export const writeDenyRequest = (scope, list) => scoped(scope, { path: '/api/config', method: 'PUT', body: { config: { approvals: { deny: list } } } })

/** A list as Hermes would read it: strings only, or null when malformed. */
function listOf(raw) {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw) || raw.some(item => typeof item !== 'string')) return null
  return raw
}

/** The two lists from a GET /api/config answer. `null` = not editable here. */
export function permissionsFrom(config) {
  const approvals = config && typeof config.approvals === 'object' ? config.approvals : {}
  return { allow: listOf(config?.command_allowlist), deny: listOf(approvals?.deny), mode: String(approvals?.mode || '') }
}

/** True when an entry reads as one of Hermes's pattern names. */
export function isPatternName(entry) {
  const text = String(entry || '').trim()
  return Boolean(text) && !GLOB.test(text) && text.includes(' ') && PATTERN_NAME.test(text)
}

/** The plain-English line for an allowlist entry. */
export function allowLabel(entry) {
  const text = String(entry || '').trim()
  if (isPatternName(text)) return `Any “${text}” command (approved with Always)`
  if (GLOB.test(text)) return `Commands like “${text}”`
  return `The command “${text}”`
}

/** The plain-English line for a deny rule (globs, case-insensitive). */
export function denyLabel(entry) {
  const text = String(entry || '').trim()
  return GLOB.test(text) ? `Commands like “${text}”` : `The command “${text}”`
}

/** The tooltip: the raw entry and where it lives. */
export function entryTooltip(kind, entry) {
  return kind === 'allow' ? `command_allowlist entry in config.yaml: ${entry}` : `approvals.deny rule in config.yaml: ${entry}`
}

/** What stops an add, or ''. */
export function entryProblem(list, entry) {
  const text = String(entry || '').trim()
  if (!text) return 'Type a command or pattern'
  if (text.length > 500) return 'That is too long for one rule'
  if (/[\r\n]/.test(text)) return 'One line per rule'
  if ((list || []).includes(text)) return 'Already on the list'
  return ''
}

/** The list after one change (add or remove), against what is on disk now. */
export function applyChange(list, change) {
  const current = Array.isArray(list) ? list : []
  const entry = String(change?.entry || '').trim()
  if (change?.op === 'add') return current.includes(entry) ? current : [...current, entry]
  return current.filter(item => item !== entry)
}

/** True when two lists hold the same entries in the same order. */
export function sameList(a, b) {
  return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, i) => item === b[i])
}

export const LIST_CHANGED = 'This list changed, reloaded — try again.'

/** The cli.exec argv for Hermes's dry-run verdict on a command. */
export function previewArgv(profile, text) {
  return ['--profile', String(profile), 'approvals', 'test', '--json', '--', String(text || '').trim()]
}

/** Hermes's verdict (approvals_test.py evaluate_command JSON) in plain words. */
export function previewLine(output) {
  let verdict
  try {
    const raw = String(output || '')
    verdict = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1))
  } catch {
    return ''
  }
  const rule = verdict?.rule ? ` (“${verdict.rule}”)` : ''
  switch (verdict?.verdict) {
    case 'ask-approval':
      return `Today Hermes asks before this${rule}.`
    case 'allow':
      return /allowlist/.test(String(verdict.detail || '')) ? 'Today Hermes already runs this without asking (it is on the allowed list).' : 'Today Hermes runs this without asking.'
    case 'user-deny':
      return `Today Hermes blocks this: it matches an “Always blocked” rule${rule}.`
    case 'hardline-deny':
      return `Hermes always blocks this${rule}, whatever the lists say.`
    case 'scan-incomplete-deny':
      return 'Hermes could not read the whole command, so only a person may approve it, once.'
    default:
      return ''
  }
}

export const APPLIES_NOTE = 'Applies to this bot’s next command. No restart needed.'
