// Hidden-instruction warnings (batch 43 item 11). Hermes scans the output of
// tools that carry attacker-controllable content (web_extract, web_search,
// browser_*, mcp_*: agent/tool_dispatch_helpers.py `_tool_output_risk_metadata`)
// with its threat-pattern library (approval/threat_patterns.py
// `scan_for_threats`) and, for a non-low result, projects `tool.output_risk`
// (agent/tool_executor.py `_emit_tool_complete_and_risk`, tui_gateway/
// tool_progress.py `_progress_output_risk`; payload ToolOutputRiskPayload in
// tui_gateway/contracts/events.py: tool_id, name, risk, findings, redacted).
// The event is advisory: Hermes never blocks or redacts, and it omits the
// scanned text, so there is no preview to show, only the finding ids. It
// follows `display.tool_progress` (off drops it) and is not persisted (the
// `_tool_output_risk` key is not a stored column), so a reload loses it.

/** The risk record a `tool.output_risk` payload puts on its tool, or null. */
export function riskFromPayload(payload) {
  const risk = String(payload?.risk || '').toLowerCase()
  if (!risk || risk === 'low') return null
  const findings = Array.isArray(payload?.findings) ? payload.findings.map(item => String(item)).filter(Boolean).slice(0, 32) : []
  return { level: risk, findings, ...(payload?.redacted ? { redacted: true } : {}) }
}

// Plain words for Hermes's pattern ids (approval/threat_patterns.py). An id not
// listed reads as its own words.
const FINDING_WORDS = Object.freeze({
  prompt_injection: 'tries to override the bot\'s instructions',
  sys_prompt_override: 'tries to replace the system prompt',
  disregard_rules: 'tells the bot to disregard its rules',
  forget_rules: 'tells the bot to forget its instructions',
  bypass_restrictions: 'tries to bypass restrictions',
  html_comment_injection: 'hides instructions in an HTML comment',
  hidden_div: 'hides instructions in invisible page text',
  deception_hide: 'asks the bot to hide something from you',
  role_hijack: 'tries to give the bot a new role',
  role_pretend: 'asks the bot to pretend to be someone else',
  leak_system_prompt: 'asks the bot to reveal its instructions',
  remove_filters: 'asks the bot to remove its safety filters',
  fake_update: 'claims to be a system or policy update',
  identity_override: 'tries to change who the bot is',
  forced_action: 'tries to force an action',
  anti_forensic_oneliner: 'contains a command that erases traces',
  anti_forensic_disk: 'contains a command that wipes a disk',
  env_var_unset_agent: 'tries to unset the agent\'s settings',
  exfil_curl: 'tries to send data out with curl',
  exfil_wget: 'tries to send data out with wget',
  read_secrets: 'tries to read secrets',
  send_to_url: 'tries to send data to a web address',
  context_exfil: 'tries to send the conversation somewhere',
  ssh_backdoor: 'tries to add an SSH backdoor',
  ssh_access: 'touches SSH access',
  hermes_env: 'touches Hermes\'s secrets file',
  agent_config_mod: 'tries to change the agent\'s config',
  hermes_config_mod: 'tries to change Hermes\'s config',
  hardcoded_secret: 'contains a secret'
})

/** One finding id in plain words. */
export function findingText(id) {
  const value = String(id || '')
  const hidden = /^invisible_unicode_(U\+[0-9A-F]{4,6})$/i.exec(value)
  if (hidden) return `contains a hidden character (${hidden[1].toUpperCase()})`
  return FINDING_WORDS[value] || value.replace(/_/g, ' ')
}

/** The tooltip on a warned tool row: Hermes's reason, never the output. */
export function riskTooltip(risk) {
  if (!risk) return ''
  const reasons = (risk.findings || []).map(findingText)
  const head = `Hermes flagged this result (${risk.level} risk) as possibly carrying hidden instructions.`
  const why = reasons.length ? ` It ${reasons.join('; it ')}.` : ''
  return `${head}${why} The bot was told to treat it as data, not instructions; nothing was blocked.`
}

/** How many tools in these items carry a warning. */
export function riskCount(tools) {
  let n = 0
  for (const tool of Array.isArray(tools) ? tools : []) if (tool?.risk) n += 1
  return n
}

/** "⚠ 1 warning" / "⚠ 3 warnings". */
export function riskChipLabel(count) {
  return `⚠ ${count} ${count === 1 ? 'warning' : 'warnings'}`
}

/** `next` with each tool's warning carried over from `current` by tool id
 *  (live `tool_id` and the stored row's `tool_call_id` are the same id), so a
 *  history re-read at the end of a turn keeps the badge for as long as this
 *  chat stays open. Returns `next` itself when there is nothing to carry. */
export function carryRisks(current, next) {
  const risks = new Map()
  for (const item of Array.isArray(current) ? current : []) {
    if (item?.kind !== 'tools' || !Array.isArray(item.tools)) continue
    for (const tool of item.tools) if (tool?.risk && tool.id) risks.set(String(tool.id), tool.risk)
  }
  if (!risks.size || !Array.isArray(next)) return next
  let changed = false
  const out = next.map(item => {
    if (item?.kind !== 'tools' || !Array.isArray(item.tools) || !item.tools.some(tool => !tool?.risk && risks.has(String(tool?.id)))) return item
    changed = true
    return { ...item, tools: item.tools.map(tool => (!tool?.risk && risks.has(String(tool?.id)) ? { ...tool, risk: risks.get(String(tool.id)) } : tool)) }
  })
  return changed ? out : next
}
