// A turn's work, as the Bot Chat draws it (display only; the transcript keeps
// every item):
//
// - **"Worked for" row.** With work rows hidden (the default), a turn that
//   called tools gets ONE collapsed row, "Worked for 2m 14s · 6 steps", where
//   its work starts. Opening it shows that turn's tool rows, thoughts and
//   background lines in place. Like stock v1.0.0's fold
//   (apps/desktop/src/components/assistant-ui/thread/turn-work-fold.tsx,
//   Hermes 532a8133ae01 / 3f521e42240 / 2e0157dd930): no row for a turn with
//   no tool steps, and a call that stays visible on its own (a helper card
//   below) is not a step. The open state is keyed by the chat and the turn's
//   first message's React identity (renderKey, kept across re-reads by
//   history.js carryKeys), so a re-read of the same turn keeps it open. With
//   the palette's "show work rows" on, every row shows as before and no fold
//   row is drawn.
//
// - **Helper cards.** Delegated work is a card that is never folded:
//   * `delegate_task` calls that spawn (or continue) a run (delegateAction;
//     list / steer / stop stay tool rows): one card per child task, with live
//     status from Hermes's `subagent.*` frames (tui_gateway/tool_progress.py
//     _progress_subagent, contract tui_gateway/contracts/events.py
//     SubagentEventPayload; the reducer keeps them in `chat.subagents`) and,
//     after a reload, from the tool's stored result (agent/subagents/batch.py:
//     `{"results": [{task_index, status, summary, duration_seconds}]}`). A
//     child joins its card by the ids Hermes stamps on both sides
//     (`subagent_id`, `delegation_id`; joinHelpers), the goal text only as a
//     fallback for results without ids when one card alone could own it. A
//     continued child (same subagent_id, new delegation id) starts a new run
//     in the record; the finished one stays with its own card. Stop
//     uses Hermes's `subagent.interrupt` (tui_gateway/methods_subagents.py),
//     offered only while a live child with an id is running, as stock's status
//     stack does (app/chat/composer/status-stack/subagent-controls.tsx).
//   * Bot-to-bot messages: the terminal command the messaging protocol
//     teaches (profileOps.js: `hermes -p <agent> chat … -q "Message from 🤖 …"`).
//     The card names the bot messaged and what was said; Hermes offers no
//     per-call cancel for one terminal command, so it has no Stop.
//
// - **Edited files.** Files a finished turn wrote or patched (`write_file`,
//   `patch`, `edit_file`: the tools stock keeps outside its fold,
//   apps/desktop/src/lib/tool-render-class.ts isFileEditTool) become file
//   cards after the turn's reply, at the absolute path the tool's RESULT
//   reports (editedFiles), minus files a `MEDIA:` line in the turn already
//   sends (compared as resolved absolute paths).

import { riskCount } from './outputRisk.js'
import { extractMedia, filePath, mediaKind, mediaName } from './media.js'
import { formatWorked, startsTurn } from './workTime.js'

export const DELEGATE_TOOL = 'delegate_task'
export const FILE_EDIT_TOOLS = new Set(['write_file', 'patch', 'edit_file'])

function parseJson(text) {
  if (typeof text !== 'string') return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** A tool's arguments as an object (items carry them as pretty JSON text,
 *  tools.js argsText). */
export function toolArgs(tool) {
  const value = typeof tool?.args === 'string' ? parseJson(tool.args) : tool?.args
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function resultObject(tool) {
  const value = typeof tool?.result === 'string' ? parseJson(tool.result) : tool?.result
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null
}

const oneLine = text => String(text || '').replace(/\s+/g, ' ').trim()

// ── bot-to-bot messages ─────────────────────────────────────────────────────

const PEER_TARGET_RE = /\bhermes\s+(?:-p|--profile)(?:\s+|=)(?:"([^"]+)"|'([^']+)'|([^\s"';&|]+))/
const PEER_TEXT_RE = /Message from 🤖[^:\n]*:\s*([\s\S]*?)["']\s*(?:$|[\s;&|])/

/** A terminal call that messages another bot (`{ to, text }`), or null. */
export function peerMessage(tool) {
  const command = toolArgs(tool).command
  if (typeof command !== 'string' || !/Message from 🤖/.test(command) || !/\bchat\b/.test(command)) return null
  const target = PEER_TARGET_RE.exec(command)
  const to = target ? target[1] || target[2] || target[3] : ''
  if (!to) return null
  const text = PEER_TEXT_RE.exec(command)
  return { to, text: oneLine(text ? text[1] : '') }
}

// ── delegated children ──────────────────────────────────────────────────────

/**
 * What a `delegate_task` call does: `spawn` (also when it names no action),
 * `continue`, or a control action. Hermes's actions are spawn / list / steer /
 * stop / continue (tools/delegate_task_tool.py DELEGATE_TASK_SCHEMA `action`);
 * list / steer / stop return at once and start nothing
 * (agent/subagents/registry.py `_CONTROL_ACTIONS`), and any other action is
 * refused. Only spawn, and a continue that starts a run, draw helper cards;
 * every other call stays an ordinary tool row with its output.
 */
export function delegateAction(tool) {
  const action = toolArgs(tool).action
  const value = typeof action === 'string' ? action.trim().toLowerCase() : ''
  return !value || value === 'spawn' ? 'spawn' : value
}

/** A continue's result shows a run started: the dispatch handle (new
 *  `delegation_id`, same subagent, agent/subagents/continuation.py
 *  `continue_subagent`) or a joined result; an error means nothing ran. */
function continueStarted(tool) {
  const result = resultObject(tool)
  return Boolean(result && !result.error && (result.delegation_id || Array.isArray(result.results)))
}

/** The child goals a `delegate_task` call asked for, in order (a continue:
 *  its one follow-up instruction). */
export function delegateTasks(tool) {
  const args = toolArgs(tool)
  if (delegateAction(tool) === 'continue') return [{ index: 0, goal: oneLine(args.message) }]
  if (Array.isArray(args.tasks) && args.tasks.length) {
    return args.tasks.map((task, index) => ({ index, goal: oneLine(task?.goal || (typeof task === 'string' ? task : '')) }))
  }
  return [{ index: 0, goal: oneLine(args.goal) }]
}

/** working / done / failed / stopped from a Hermes child status. */
export function helperState(status) {
  const value = String(status || '').toLowerCase()
  if (['completed', 'complete', 'ok', 'success', 'succeeded', 'done'].includes(value)) return 'done'
  if (['failed', 'failure', 'error', 'timeout'].includes(value)) return 'failed'
  if (value === 'interrupted' || value === 'cancelled' || value === 'stopped') return 'stopped'
  if (['queued', 'running', 'waiting_to_resume', 'started'].includes(value)) return 'working'
  return ''
}

/** A result entry as the card reads it: `{ state, summary, durationS }`
 *  (`refused`: its backend refused the task, no child ran). */
function storedRow(row) {
  const refused = Boolean(row.route && typeof row.route === 'object' && row.route.refused === true)
  return {
    state: helperState(row.status) || (row.error || refused ? 'failed' : ''),
    summary: typeof row.summary === 'string' && row.summary.trim() ? row.summary.trim() : typeof row.error === 'string' ? row.error.trim() : '',
    ...(Number.isFinite(row.duration_seconds) ? { durationS: row.duration_seconds } : {}),
    ...(refused ? { refused: true } : {})
  }
}

/** Per task index, what the stored result says: `{ state, summary, durationS }`;
 *  `background` when the call only started a background delegation. Also the
 *  identity Hermes gives the call's children: `delegationId` (the settled
 *  result and the dispatch handle both carry it, agent/subagents/batch.py
 *  `combined["delegation_id"]` / `_dispatched_payload`), per index the unit's
 *  own id when one call was split into units (`units[].delegation_id`,
 *  `task_indexes`) and the child's `subagent_id` (`results[].subagent_id`,
 *  batch.py `entry["subagent_id"]`; the handle's `subagent_ids`).
 *
 *  A task its backend refused has no child (agent/subagents/spawn.py
 *  `_build_children` skips it; its entry is routes.py `refused_entry`:
 *  `{task_index, status: "error", error, route: {refused: true}}`). A joined
 *  result lists it among `results`; the dispatch handle lists it under
 *  `refused` and its `subagent_ids` holds the RUNNABLE children only, in task
 *  order (batch.py `_dispatched_payload`: `sids` over `batch.children`), so
 *  the ids map onto the task indexes left after the refused ones. When that
 *  cannot be done exactly (a malformed refusal, a count that does not add
 *  up), the indexes that needed it are `ambiguous`: no live status, no Stop. */
export function delegateResults(tool) {
  const result = resultObject(tool)
  const out = new Map()
  const subagentIds = new Map()
  const unitIds = new Map()
  const ambiguous = new Set()
  if (!result) return { byIndex: out, background: false, error: '', delegationId: '', subagentIds, unitIds, ambiguous }
  const taskCount = delegateTasks(tool).length
  const rows = Array.isArray(result.results) ? result.results : []
  rows.forEach((row, i) => {
    if (!row || typeof row !== 'object') return
    const index = Number.isInteger(row.task_index) ? row.task_index : i
    out.set(index, storedRow(row))
    if (typeof row.subagent_id === 'string' && row.subagent_id) subagentIds.set(index, row.subagent_id)
  })
  // Refused tasks of a background call (the handle's `refused`).
  let malformed = false
  const refused = new Set()
  if (Array.isArray(result.refused)) {
    for (const entry of result.refused) {
      const index = entry && typeof entry === 'object' ? entry.task_index : undefined
      if (!Number.isInteger(index) || index < 0 || index >= taskCount || refused.has(index)) {
        malformed = true
        continue
      }
      refused.add(index)
      out.set(index, { ...storedRow({ ...entry, route: { ...(entry.route || {}), refused: true } }), state: 'failed' })
    }
  }
  for (const [index, row] of out) if (row.refused) refused.add(index)
  if (Array.isArray(result.units)) {
    for (const unit of result.units) {
      if (!unit || typeof unit.delegation_id !== 'string' || !unit.delegation_id || !Array.isArray(unit.task_indexes)) continue
      for (const index of unit.task_indexes) {
        if (!Number.isInteger(index)) continue
        // A unit only runs built children (batch.py `_units_of` over
        // `batch.children`): one listing a refused task contradicts the
        // refusal, so no index can be trusted.
        if (refused.has(index)) malformed = true
        else unitIds.set(index, unit.delegation_id)
      }
    }
  }
  const runnable = []
  for (let index = 0; index < taskCount; index++) if (!refused.has(index)) runnable.push(index)
  if (Array.isArray(result.subagent_ids)) {
    const ids = result.subagent_ids
    const count = Number.isInteger(result.count) ? result.count : ids.length
    if (!malformed && ids.length === runnable.length && count === runnable.length) {
      ids.forEach((id, k) => {
        if (typeof id === 'string' && id && !subagentIds.has(runnable[k])) subagentIds.set(runnable[k], id)
      })
    } else malformed = true
  }
  if (malformed) for (const index of runnable) if (!subagentIds.has(index)) ambiguous.add(index)
  const delegationId = typeof result.delegation_id === 'string' ? result.delegation_id : ''
  const background = !rows.length && Boolean(result.delegation_id || result.background || result.status === 'dispatched')
  const error = !rows.length && typeof result.error === 'string' ? result.error.trim() : ''
  return { byIndex: out, background, error, delegationId, subagentIds, unitIds, ambiguous }
}

/** A finished run of a child, as kept for its own card. */
function pastRun(record) {
  return {
    delegationId: record.delegationId || '',
    status: record.status,
    startedAt: record.startedAt,
    updatedAt: record.updatedAt,
    ...(record.model ? { model: record.model } : {}),
    ...(record.durationS !== undefined ? { durationS: record.durationS } : {}),
    ...(record.summary ? { summary: record.summary } : {})
  }
}

const STARTS = new Set(['subagent.spawn_requested', 'subagent.start'])
const terminal = status => ['done', 'failed', 'stopped'].includes(helperState(status))

/** A frame's status for a run whose last status was `prevStatus`. A finished
 *  run stays finished through a late progress / thinking / tool frame. */
function frameStatus(type, payload, prevStatus) {
  if (terminal(prevStatus) && !STARTS.has(type) && type !== 'subagent.complete') return prevStatus
  if (typeof payload.status === 'string' && payload.status) return payload.status
  if (type === 'subagent.complete') return 'completed'
  if (type === 'subagent.start') return 'running'
  return prevStatus || (type === 'subagent.spawn_requested' ? 'queued' : 'running')
}

/** One frame folded into an archived run: it updates that run only. */
function updatePastRun(run, type, payload, now) {
  return {
    ...run,
    status: frameStatus(type, payload, run.status),
    updatedAt: now,
    ...(typeof payload.model === 'string' && payload.model ? { model: payload.model } : {}),
    ...(Number.isFinite(payload.duration_seconds) ? { durationS: payload.duration_seconds } : {}),
    ...(typeof payload.summary === 'string' && payload.summary.trim() ? { summary: payload.summary.trim() } : {})
  }
}

/**
 * The reducer's view of one `subagent.*` frame. Each frame carries the
 * child's identity (agent/subagents/progress.py `_identity_kwargs`:
 * `subagent_id`, and `delegation_id` once the call has stamped it; wire order
 * tui_gateway/tool_progress.py `_SUBAGENT_FIELDS`); there is no sequence
 * number, so arrival order is the order.
 *
 * A record holds a child's CURRENT run at its top level and its earlier runs,
 * one per delegation id, under `past`. Hermes's continue reuses the
 * subagent_id with a new delegation id (agent/subagents/continuation.py
 * `_start`). The current run is the one whose spawn_requested / start came
 * last: a start for a delegation id the record has not seen, or a start after
 * a finished run, makes a new current run (status, answer, duration and start
 * time reset) and archives the one before. Any frame for an archived
 * delegation updates only that archived run and never becomes current again,
 * and a non-start frame for a delegation id never seen is kept as an archived
 * run: only a start makes a run current, so only that run can offer Stop.
 */
export function applySubagentEvent(subagents, type, payload, now) {
  const map = subagents && typeof subagents === 'object' ? subagents : {}
  if (!payload || typeof payload !== 'object') return map
  const goal = oneLine(payload.goal)
  const taskIndex = Number.isInteger(payload.task_index) ? payload.task_index : 0
  const id = String(payload.subagent_id || '') || `goal:${goal}:${taskIndex}`
  const delegationId = typeof payload.delegation_id === 'string' ? payload.delegation_id : ''
  const before = map[id]
  const pastRuns = Array.isArray(before?.past) ? before.past : []
  const store = record => {
    const next = { ...map, [id]: record }
    const ids = Object.keys(next)
    if (ids.length > 64) delete next[ids[0]]
    return next
  }

  if (before && delegationId && delegationId !== before.delegationId) {
    // A frame of an archived run: that run only.
    const at = pastRuns.findLastIndex(run => run.delegationId === delegationId)
    if (at >= 0) {
      const past = pastRuns.slice()
      past[at] = updatePastRun(past[at], type, payload, now)
      return store({ ...before, past })
    }
    // A delegation never seen: only a start makes it current.
    if (!STARTS.has(type) && !(before.delegationId === '' && !terminal(before.status))) {
      const run = updatePastRun({ delegationId, status: '', startedAt: now, updatedAt: now }, type, payload, now)
      return store({ ...before, past: [...pastRuns, run].slice(-8) })
    }
  }
  // A new run of the same child: a start for an unseen delegation id, or a
  // start after a finished run.
  const restarted =
    Boolean(before) &&
    STARTS.has(type) &&
    (terminal(before.status) || Boolean(delegationId && before.delegationId && delegationId !== before.delegationId))
  const past = restarted ? [...pastRuns, pastRun(before)].slice(-8) : pastRuns
  const prev = restarted ? { subagentId: before.subagentId, goal: before.goal, taskCount: before.taskCount, ...(before.model ? { model: before.model } : {}) } : before
  return store({
    id,
    ...(past.length ? { past } : {}),
    subagentId: String(payload.subagent_id || prev?.subagentId || ''),
    delegationId: delegationId || prev?.delegationId || '',
    goal: goal || prev?.goal || '',
    taskIndex,
    taskCount: Number.isInteger(payload.task_count) ? payload.task_count : prev?.taskCount || 1,
    status: frameStatus(type, payload, prev?.status),
    startedAt: prev?.startedAt ?? now,
    // When this run's own start frame arrived (a goal-only join needs it to offer Stop).
    ...(STARTS.has(type) && !prev?.startSeenAt ? { startSeenAt: now } : prev?.startSeenAt ? { startSeenAt: prev.startSeenAt } : {}),
    updatedAt: now,
    ...(typeof payload.model === 'string' && payload.model ? { model: payload.model } : prev?.model ? { model: prev.model } : {}),
    ...(Number.isFinite(payload.duration_seconds) ? { durationS: payload.duration_seconds } : prev?.durationS !== undefined ? { durationS: prev.durationS } : {}),
    ...(typeof payload.summary === 'string' && payload.summary.trim() ? { summary: payload.summary.trim() } : prev?.summary ? { summary: prev.summary } : {}),
    ...(type === 'subagent.tool' && typeof payload.tool_name === 'string' ? { lastTool: payload.tool_name } : prev?.lastTool ? { lastTool: prev.lastTool } : {})
  })
}

// A child of a call carries the call's bare delegation id; one call split
// into async units gives each unit that id plus a suffix (…-1, …-2), the rule
// stock's delegate card joins by (apps/desktop/src/components/assistant-ui/
// tool/delegate-model.ts `sameDelegation`).
const sameDelegation = (child, call) => Boolean(child && call) && (child === call || child.startsWith(`${call}-`))

/** Every delegate card the given calls draw, with the identity Hermes gave
 *  it (empty when the call has no result yet, or an old one without ids). */
function delegateCards(tools) {
  const cards = []
  for (const tool of tools) {
    if (String(tool?.name || '') !== DELEGATE_TOOL) continue
    const action = delegateAction(tool)
    if (action !== 'spawn' && action !== 'continue') continue
    const results = delegateResults(tool)
    // A continue runs the same child again: its subagent_id is in the call.
    const resumed = action === 'continue' && typeof toolArgs(tool).subagent_id === 'string' ? toolArgs(tool).subagent_id.trim() : ''
    for (const task of delegateTasks(tool)) {
      const stored = results.byIndex.get(task.index)
      cards.push({
        key: `${tool.id}:${task.index}`,
        tool,
        task,
        subagentId: results.subagentIds.get(task.index) || resumed,
        delegationId: results.unitIds.get(task.index) || results.delegationId,
        settled: Boolean(stored?.state),
        // No child of its own to show (refused), or none that can be named
        // for sure (ambiguous): it never joins a live run.
        unjoinable: Boolean(stored?.refused) || results.ambiguous.has(task.index)
      })
    }
  }
  return cards
}

/** A record's current run, as a card reads it (`live`: Stop may target it). */
const liveRun = record => ({ ...record, live: true })

/**
 * The run a card with an identity shows, or null. A card that knows its
 * delegation id takes the child's current run when that run carries the id
 * (`exact`), else the earlier run that did (a continued child keeps its
 * subagent_id and gets a new delegation id), else a current run whose frames
 * have no id yet and that started after the call. A card that only knows the
 * subagent id (a continue still being placed) takes a run started after the
 * call, never the finished run before it. A card whose own result says its
 * run finished takes only an exact or archived match: a later run of the same
 * child is never its run.
 */
function identityRun(card, records) {
  const since = card.tool.startedAt
  const fresh = run => !since || (run.startedAt || 0) >= since - 1000
  for (const record of records) {
    if (card.subagentId ? record.subagentId !== card.subagentId : record.taskIndex !== card.task.index) continue
    if (card.delegationId) {
      if (sameDelegation(record.delegationId, card.delegationId)) return { ...liveRun(record), exact: true }
      const past = (Array.isArray(record.past) ? record.past : []).findLast(run => sameDelegation(run.delegationId, card.delegationId))
      if (past) return { ...past, id: record.id, subagentId: record.subagentId, live: false }
      if (card.subagentId && !card.settled && !record.delegationId && fresh(record)) return liveRun(record)
      continue
    }
    if (!card.settled && fresh(record)) return liveRun(record)
  }
  return null
}

/**
 * Live child runs joined to delegate cards, keyed `${tool.id}:${index}`.
 * Exact joins first, by the identity Hermes stamps on both sides
 * (`subagent_id`, `delegation_id`); a child stamped with a delegation id that
 * a card owns is never another card's. A goal-text match is only a fallback
 * for results without ids, and only when exactly one card for that goal is
 * unresolved (no identity and no settled result for its task); with two such
 * cards neither gets live status or Stop. A goal match offers Stop only for a
 * run whose own start frame came after the call began, never for an older run.
 */
export function joinHelpers(tools, subagents) {
  const records = Object.values(subagents || {}).filter(record => record && typeof record === 'object')
  const cards = delegateCards(Array.isArray(tools) ? tools : [])
  const joined = new Map()
  const taken = new Set()
  // A child's current run belongs to one card at most: the card whose
  // delegation id it carries; with no such card and several claiming it by
  // weaker signs, to none of them (no live status, no Stop).
  const claims = new Map()
  for (const card of cards) {
    if (card.unjoinable || (!card.subagentId && !card.delegationId)) continue
    const run = identityRun(card, records)
    if (!run) continue
    if (!run.live) {
      joined.set(card.key, run)
      continue
    }
    claims.set(run.id, [...(claims.get(run.id) || []), { card, run }])
  }
  for (const [id, list] of claims) {
    const exact = list.filter(claim => claim.run.exact)
    const owner = exact.length === 1 ? exact[0] : list.length === 1 ? list[0] : null
    if (owner) joined.set(owner.card.key, owner.run)
    taken.add(id)
  }
  const owned = cards.map(card => card.delegationId).filter(Boolean)
  const byGoal = new Map()
  for (const card of cards) {
    if (card.unjoinable || card.subagentId || card.delegationId || card.settled) continue
    byGoal.set(card.task.goal, [...(byGoal.get(card.task.goal) || []), card])
  }
  for (const [goal, group] of byGoal) {
    if (group.length !== 1 || !goal) continue
    const [card] = group
    const since = card.tool.startedAt
    const pool = records.filter(
      record =>
        record.goal === goal &&
        !taken.has(record.id) &&
        !owned.some(id => sameDelegation(record.delegationId, id)) &&
        !(since && record.updatedAt && record.updatedAt < since - 60_000)
    )
    const exact = pool.filter(record => record.taskIndex === card.task.index)
    const best = (exact.length ? exact : pool).reduce((top, record) => (!top || (record.startedAt || 0) >= (top.startedAt || 0) ? record : top), null)
    if (best) {
      // A goal match is a guess, not ownership. It offers Stop only for a run
      // whose own start frame came at or after this call began; an older run
      // (its card maybe outside the loaded page) gets live status, never Stop.
      const owns = Boolean(since && best.startSeenAt && best.startSeenAt >= since)
      joined.set(card.key, { ...liveRun(best), ...(owns ? {} : { byGoal: true }) })
      taken.add(best.id)
    }
  }
  return joined
}

/** The helper cards one tool call draws (none for an ordinary call).
 *  `joined`: joinHelpers over the whole transcript (worked out for this call
 *  alone when absent). */
export function helperCards(tool, { subagents = {}, turnRunning = false, joined } = {}) {
  const name = String(tool?.name || '')
  const action = name === DELEGATE_TOOL ? delegateAction(tool) : ''
  if (action === 'spawn' || action === 'continue') {
    const tasks = delegateTasks(tool)
    const { byIndex, background, error } = delegateResults(tool)
    const runs = joined || joinHelpers([tool], subagents)
    // A continue is a card once it started its run (its result, or while the
    // call runs, the child's own frames); refused, it is the tool row with
    // Hermes's error.
    if (action === 'continue' && !continueStarted(tool) && !(tool.status === 'running' && runs.has(`${tool.id}:0`))) return []
    return tasks.map(task => {
      const stored = byIndex.get(task.index)
      const live = runs.get(`${tool.id}:${task.index}`) || null
      // The card's own settled result has the last word on its run.
      const finished = ['done', 'failed', 'stopped'].includes(stored?.state)
      let state = (finished ? stored.state : helperState(live?.status) || stored?.state) || ''
      if (!state) {
        if (tool.status === 'running') state = 'working'
        else if (tool.status === 'error' || error) state = 'failed'
        else if (background) state = turnRunning || live ? 'working' : 'background'
        else state = 'done'
      }
      const durationS = live?.durationS ?? stored?.durationS
      return {
        kind: 'helper',
        id: `helper:${tool.id}:${task.index}`,
        source: 'subagent',
        name: tasks.length > 1 ? `Helper ${task.index + 1}` : 'Helper',
        task: task.goal || 'Delegated task',
        state,
        ...(live?.startedAt || tool.startedAt ? { startedAt: live?.startedAt || tool.startedAt } : {}),
        ...(durationS !== undefined ? { durationS } : tool.status !== 'running' && Number.isFinite(tool.duration) && tasks.length === 1 ? { durationS: tool.duration } : {}),
        ...(live?.model ? { model: live.model } : {}),
        // The settled result's summary is the whole answer (agent/subagents/
        // child_run.py: the result entry keeps `summary`, the completion
        // frame sends `summary[:500]`); the live one is only a fallback.
        answer: stored?.summary || live?.summary || (state === 'failed' ? error : '') || '',
        // Stop only for the child's current run, while that run itself says
        // it is working and the card's result does not say it ended.
        ...(state === 'working' && !finished && live?.live && !live.byGoal && helperState(live.status) === 'working' && live.subagentId ? { stopId: live.subagentId } : {})
      }
    })
  }
  const peer = peerMessage(tool)
  if (peer) {
    const state = tool.status === 'running' ? 'working' : tool.status === 'error' ? 'failed' : 'done'
    const result = typeof tool.result === 'string' ? tool.result.trim() : ''
    const answer = (() => {
      // Sent in the background (the protocol's way): the reply arrives later
      // as its own background line, so the call's output is no answer.
      if (toolArgs(tool).background === true) return ''
      const parsed = resultObject(tool)
      if (parsed && typeof parsed.output === 'string') return parsed.output.trim()
      return parsed ? '' : result
    })()
    return [
      {
        kind: 'helper',
        id: `helper:${tool.id}`,
        source: 'bot',
        name: peer.to,
        bot: peer.to,
        task: peer.text || 'Message',
        state,
        ...(tool.startedAt ? { startedAt: tool.startedAt } : {}),
        ...(Number.isFinite(tool.duration) ? { durationS: tool.duration } : {}),
        answer
      }
    ]
  }
  return []
}

/** "Working", "Done", "Failed", "Stopped", "Running in background". */
export function helperStateLabel(state, source = 'subagent') {
  if (state === 'working') return source === 'bot' ? 'Messaging' : 'Working'
  if (state === 'failed') return 'Failed'
  if (state === 'stopped') return 'Stopped'
  if (state === 'background') return 'Running in background'
  return source === 'bot' ? 'Sent' : 'Done'
}

/** Elapsed or final time: "41s", "3m 12s". */
export function helperTime(card, now = Date.now()) {
  if (card.state === 'working' && card.startedAt) return formatWorked(Math.max(0, now - card.startedAt))
  if (Number.isFinite(card.durationS) && card.durationS > 0) return formatWorked(card.durationS * 1000)
  return ''
}

// ── edited files ────────────────────────────────────────────────────────────

const DRIVE_RE = /^[A-Za-z]:[\\/]/

/** `path` as an absolute path ('' when it cannot be one): a relative path is
 *  joined to `cwd` (itself absolute), and a POSIX path's `.` / `..` parts and
 *  doubled slashes are folded, so two spellings of one file compare equal.
 *  A `~` path is never guessed at. A Windows drive path is kept as written. */
export function absolutePath(path, cwd = '') {
  let value = filePath(String(path || '').trim())
  if (!value) return ''
  if (DRIVE_RE.test(value)) return value
  if (!value.startsWith('/')) {
    const base = filePath(String(cwd || '').trim())
    if (value.startsWith('~') || !base) return ''
    if (DRIVE_RE.test(base)) return `${base.replace(/[\\/]+$/, '')}\\${value}`
    if (!base.startsWith('/')) return ''
    value = `${base}/${value}`
  }
  const parts = []
  for (const part of value.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  return `/${parts.join('/')}`
}

/**
 * The absolute paths a finished file-edit call wrote, taken from its RESULT
 * (never from the call's arguments, which may be relative to a folder the
 * Desktop does not know): `resolved_path` and `files_modified`
 * (tools/file_tools.py write_file_tool, "Always report the ABSOLUTE path
 * written"; patch_tool likewise, plus `files_created` from
 * tools/file_operations_common.py PatchResult). A relative path in an older
 * result is resolved against `cwd`, the session's working folder as Hermes
 * reports it; without one it is dropped.
 */
export function editedFiles(tool, { cwd = '' } = {}) {
  if (!FILE_EDIT_TOOLS.has(String(tool?.name || '')) || tool?.status !== 'done') return []
  const result = resultObject(tool)
  if (!result || result.success === false || (typeof result.error === 'string' && result.error.trim())) return []
  const raw = typeof result.resolved_path === 'string' ? [result.resolved_path] : []
  for (const key of ['files_modified', 'files_created']) {
    if (Array.isArray(result[key])) raw.push(...result[key].filter(path => typeof path === 'string'))
  }
  const out = []
  for (const path of raw) {
    const absolute = absolutePath(path, cwd)
    if (absolute && !out.includes(absolute)) out.push(absolute)
  }
  return out
}

// ── the fold ────────────────────────────────────────────────────────────────

/** "Worked for 2m 14s · 6 steps", "Working · 3 steps", "Worked · 1 step". */
export function workFoldLabel({ steps, workedMs, running = false }) {
  const count = steps === 1 ? '1 step' : `${steps} steps`
  if (running) return `Working · ${count}`
  if (typeof workedMs === 'number' && Number.isFinite(workedMs) && workedMs >= 0) return `Worked for ${formatWorked(workedMs)} · ${count}`
  return `Worked · ${count}`
}

/** The key a turn's fold is stored under: its first item's React identity. */
export function turnKey(item) {
  return item ? String(item.renderKey ?? item.id ?? '') : ''
}

const isWorkNotice = item => item?.kind === 'notice' && Boolean(item.system)

/**
 * The transcript as drawn, turn by turn (see the top of this file).
 * `showWork`: the palette setting (every work row shows, no fold row).
 * `open`: the fold keys the reader opened. `busy`: the newest turn runs.
 * `subagents`: the reducer's live child records. `keyPrefix`: the chat.
 * `cwd`: the session's working folder (for relative paths in old results).
 * Items keep their order; returns the same array when nothing changes.
 */
export function withTurnWork(items, { showWork = false, open = new Set(), busy = false, subagents = {}, keyPrefix = '', cwd = '' } = {}) {
  const list = Array.isArray(items) ? items : []
  const segments = []
  let current = []
  for (const item of list) {
    if (startsTurn(item) && current.length) {
      segments.push(current)
      current = []
    }
    current.push(item)
  }
  if (current.length) segments.push(current)

  // Live children are joined to cards across the whole transcript at once, so
  // two calls with the same goal never both claim one child.
  const joined = joinHelpers(
    list.flatMap(item => (item?.kind === 'tools' && Array.isArray(item.tools) ? item.tools : [])),
    subagents
  )
  const out = []
  let changed = false
  segments.forEach((segment, s) => {
    const running = busy && s === segments.length - 1
    const start = startsTurn(segment[0]) ? segment[0] : null
    const key = `${keyPrefix}|${start ? turnKey(start) : 'top'}`
    const cardsFor = new Map()
    let steps = 0
    let warnings = 0
    let workedMs
    const files = []
    for (const item of segment) {
      if (item?.kind !== 'tools' || !Array.isArray(item.tools)) continue
      if (typeof item.workedMs === 'number') workedMs = item.workedMs
      const cards = []
      const rest = []
      for (const tool of item.tools) {
        const made = helperCards(tool, { subagents, turnRunning: running, joined })
        if (made.length) cards.push(...made)
        else rest.push(tool)
        for (const path of editedFiles(tool, { cwd })) if (!files.includes(path)) files.push(path)
      }
      steps += rest.length
      warnings += riskCount(item.tools)
      cardsFor.set(item, { cards, rest })
    }
    const fold = !showWork && steps > 0
    const isOpen = showWork || (fold && open.has(key))
    let foldShown = false
    const foldRow = () => {
      if (!fold || foldShown) return
      foldShown = true
      out.push({ kind: 'work-fold', id: `fold:${key}`, foldKey: key, steps, open: isOpen, running, ...(warnings ? { warnings } : {}), ...(workedMs !== undefined && !running ? { workedMs } : {}) })
      changed = true
    }
    for (const item of segment) {
      if (item?.kind === 'tools' && cardsFor.has(item)) {
        const { cards, rest } = cardsFor.get(item)
        if (rest.length) foldRow()
        if (rest.length && isOpen) {
          if (showWork && rest.length === item.tools.length) out.push(item)
          else {
            changed = true
            out.push({ ...item, tools: rest, ...(showWork ? {} : { inFold: true }) })
          }
        } else changed = true
        out.push(...cards)
        continue
      }
      if (isWorkNotice(item)) {
        foldRow()
        if (isOpen || showWork) out.push(item)
        else changed = true
        continue
      }
      if (item?.kind === 'assistant' && item.reasoning && !isOpen && !showWork) {
        changed = true
        if (!item.text && !(Array.isArray(item.reactions) && item.reactions.length)) continue
        const { reasoning: _reasoning, ...rest } = item
        out.push(rest)
        continue
      }
      out.push(item)
    }
    if (files.length && !running) {
      const sent = new Set()
      for (const item of segment) {
        if (item?.kind === 'assistant' && item.text) for (const media of extractMedia(item.text).media) sent.add(absolutePath(media.path, cwd) || media.path)
      }
      const shown = files.filter(path => !sent.has(path)).map(path => ({ path, kind: mediaKind(path), name: mediaName(path) }))
      if (shown.length) {
        changed = true
        out.push({ kind: 'turn-files', id: `files:${key}`, files: shown })
      }
    }
  })
  return changed ? out : list
}
