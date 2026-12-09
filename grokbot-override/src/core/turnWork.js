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
//   * `delegate_task` calls: one card per child task (its goal), with live
//     status from Hermes's `subagent.*` frames (tui_gateway/tool_progress.py
//     _progress_subagent, contract tui_gateway/contracts/events.py
//     SubagentEventPayload; the reducer keeps them in `chat.subagents`) and,
//     after a reload, from the tool's stored result (agent/subagents/batch.py:
//     `{"results": [{task_index, status, summary, duration_seconds}]}`). Stop
//     uses Hermes's `subagent.interrupt` (tui_gateway/methods_subagents.py),
//     offered only while a live child with an id is running, as stock's status
//     stack does (app/chat/composer/status-stack/subagent-controls.tsx).
//   * Bot-to-bot messages: the terminal command the messaging protocol
//     teaches (profileOps.js: `hermes -p <agent> chat … -q "Message from 🤖 …"`).
//     The card names the bot messaged and what was said; Hermes offers no
//     per-call cancel for one terminal command, so it has no Stop.
//
// - **Edited files.** Files a finished turn wrote or patched (`write_file`,
//   `patch`, `edit_file` with a path: the tools stock keeps outside its fold,
//   apps/desktop/src/lib/tool-render-class.ts isFileEditTool) become file
//   cards after the turn's reply, minus files a `MEDIA:` line in the turn
//   already sends.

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

/** The child goals a `delegate_task` call asked for, in order. */
export function delegateTasks(tool) {
  const args = toolArgs(tool)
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

/** Per task index, what the stored result says: `{ state, summary, durationS }`;
 *  `background` when the call only started a background delegation. */
export function delegateResults(tool) {
  const result = resultObject(tool)
  const out = new Map()
  if (!result) return { byIndex: out, background: false, error: '' }
  const rows = Array.isArray(result.results) ? result.results : []
  rows.forEach((row, i) => {
    if (!row || typeof row !== 'object') return
    const index = Number.isInteger(row.task_index) ? row.task_index : i
    out.set(index, {
      state: helperState(row.status) || (row.error ? 'failed' : ''),
      summary: typeof row.summary === 'string' ? row.summary.trim() : typeof row.error === 'string' ? row.error.trim() : '',
      ...(Number.isFinite(row.duration_seconds) ? { durationS: row.duration_seconds } : {})
    })
  })
  const background = !rows.length && Boolean(result.delegation_id || result.background)
  const error = !rows.length && typeof result.error === 'string' ? result.error.trim() : ''
  return { byIndex: out, background, error }
}

/** The reducer's view of one `subagent.*` frame. */
export function applySubagentEvent(subagents, type, payload, now) {
  const map = subagents && typeof subagents === 'object' ? subagents : {}
  if (!payload || typeof payload !== 'object') return map
  const goal = oneLine(payload.goal)
  const taskIndex = Number.isInteger(payload.task_index) ? payload.task_index : 0
  const id = String(payload.subagent_id || '') || `goal:${goal}:${taskIndex}`
  const prev = map[id]
  const status = typeof payload.status === 'string' && payload.status ? payload.status : type === 'subagent.complete' ? 'completed' : prev?.status || (type === 'subagent.spawn_requested' ? 'queued' : 'running')
  const record = {
    id,
    subagentId: String(payload.subagent_id || prev?.subagentId || ''),
    goal: goal || prev?.goal || '',
    taskIndex,
    taskCount: Number.isInteger(payload.task_count) ? payload.task_count : prev?.taskCount || 1,
    status,
    startedAt: prev?.startedAt ?? now,
    updatedAt: now,
    ...(typeof payload.model === 'string' && payload.model ? { model: payload.model } : prev?.model ? { model: prev.model } : {}),
    ...(Number.isFinite(payload.duration_seconds) ? { durationS: payload.duration_seconds } : prev?.durationS !== undefined ? { durationS: prev.durationS } : {}),
    ...(typeof payload.summary === 'string' && payload.summary.trim() ? { summary: payload.summary.trim() } : prev?.summary ? { summary: prev.summary } : {}),
    ...(type === 'subagent.tool' && typeof payload.tool_name === 'string' ? { lastTool: payload.tool_name } : prev?.lastTool ? { lastTool: prev.lastTool } : {})
  }
  const next = { ...map, [id]: record }
  const ids = Object.keys(next)
  if (ids.length > 64) delete next[ids[0]]
  return next
}

/** The live child for a task: same goal (and index when several share it),
 *  the newest one. */
function liveChild(subagents, goal, index, since) {
  const fresh = record => record && record.goal === goal && !(since && record.updatedAt && record.updatedAt < since - 60_000)
  const all = Object.values(subagents || {}).filter(fresh)
  const exact = all.filter(record => record.taskIndex === index)
  const pool = exact.length ? exact : all
  return pool.reduce((best, record) => (!best || (record.startedAt || 0) >= (best.startedAt || 0) ? record : best), null)
}

/** The helper cards one tool call draws (none for an ordinary call). */
export function helperCards(tool, { subagents = {}, turnRunning = false } = {}) {
  const name = String(tool?.name || '')
  if (name === DELEGATE_TOOL) {
    const tasks = delegateTasks(tool)
    const { byIndex, background, error } = delegateResults(tool)
    return tasks.map(task => {
      const stored = byIndex.get(task.index)
      const live = liveChild(subagents, task.goal, task.index, tool.startedAt)
      let state = helperState(live?.status) || stored?.state || ''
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
        answer: live?.summary || stored?.summary || (state === 'failed' ? error : '') || '',
        ...(state === 'working' && live?.subagentId ? { stopId: live.subagentId } : {})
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

const V4A_FILE_RE = /^\*\*\*\s+(?:Add|Update)\s+File:\s*(.+?)\s*$/gm

/** The paths a finished file-edit call wrote, or none. */
export function editedFiles(tool) {
  if (!FILE_EDIT_TOOLS.has(String(tool?.name || '')) || tool?.status !== 'done') return []
  const result = resultObject(tool)
  if (result && (result.success === false || (typeof result.error === 'string' && result.error.trim()))) return []
  const args = toolArgs(tool)
  const out = []
  for (const key of ['path', 'file_path']) {
    if (typeof args[key] === 'string' && args[key].trim()) out.push(args[key].trim())
  }
  if (!out.length && typeof args.patch === 'string') {
    for (const match of args.patch.matchAll(V4A_FILE_RE)) out.push(match[1])
  }
  return out.map(filePath).filter(Boolean)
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
 * Items keep their order; returns the same array when nothing changes.
 */
export function withTurnWork(items, { showWork = false, open = new Set(), busy = false, subagents = {}, keyPrefix = '' } = {}) {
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

  const out = []
  let changed = false
  segments.forEach((segment, s) => {
    const running = busy && s === segments.length - 1
    const start = startsTurn(segment[0]) ? segment[0] : null
    const key = `${keyPrefix}|${start ? turnKey(start) : 'top'}`
    const cardsFor = new Map()
    let steps = 0
    let workedMs
    const files = []
    for (const item of segment) {
      if (item?.kind !== 'tools' || !Array.isArray(item.tools)) continue
      if (typeof item.workedMs === 'number') workedMs = item.workedMs
      const cards = []
      const rest = []
      for (const tool of item.tools) {
        const made = helperCards(tool, { subagents, turnRunning: running })
        if (made.length) cards.push(...made)
        else rest.push(tool)
        for (const path of editedFiles(tool)) if (!files.includes(path)) files.push(path)
      }
      steps += rest.length
      cardsFor.set(item, { cards, rest })
    }
    const fold = !showWork && steps > 0
    const isOpen = showWork || (fold && open.has(key))
    let foldShown = false
    const foldRow = () => {
      if (!fold || foldShown) return
      foldShown = true
      out.push({ kind: 'work-fold', id: `fold:${key}`, foldKey: key, steps, open: isOpen, running, ...(workedMs !== undefined && !running ? { workedMs } : {}) })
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
        if (item?.kind === 'assistant' && item.text) for (const media of extractMedia(item.text).media) sent.add(media.path)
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
