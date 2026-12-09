// Batch 43 item 11: hidden-instruction warnings. Hermes's `tool.output_risk`
// (tui_gateway/tool_progress.py _progress_output_risk; payload tool_id, name,
// risk, findings, redacted) lands on its tool row as a red badge with the
// reason in a tooltip, and the turn's "Worked for" row carries a "⚠ N
// warnings" chip so it shows while rows are closed. Nothing opens or blocks.

import assert from 'node:assert/strict'
import { existsSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

import { CONTRACT_EVENTS } from '../src/core/contract.js'
import { rebuildItems } from '../src/core/history.js'
import { carryRisks, findingText, riskChipLabel, riskFromPayload, riskTooltip } from '../src/core/outputRisk.js'
import { applyEvent, initialChatState } from '../src/core/reducer.js'
import { withTurnWork } from '../src/core/turnWork.js'

const ready = existsSync(new URL('../node_modules/esbuild', import.meta.url)) && existsSync(new URL('../node_modules/react-dom', import.meta.url))
const skip = !ready && 'dev dependencies not installed'

const T0 = Date.UTC(2026, 11, 9, 9, 0, 0)
const ev = (type, payload) => ({ type, session_id: 'rt', payload })
const RISK = { tool_id: 'call-1', name: 'web_extract', risk: 'high', findings: ['prompt_injection', 'invisible_unicode_U+200B'], redacted: false }

function liveTurn() {
  let s = initialChatState([{ kind: 'user', id: 'u1', text: 'read this page', at: T0 }])
  s = applyEvent(s, ev('message.start', {}), T0 + 10)
  s = applyEvent(s, ev('tool.start', { tool_id: 'call-1', name: 'web_extract' }), T0 + 20)
  s = applyEvent(s, ev('tool.complete', { tool_id: 'call-1', name: 'web_extract', summary: 'Read 1 page', duration_s: 2 }), T0 + 30)
  s = applyEvent(s, ev('tool.start', { tool_id: 'call-2', name: 'terminal' }), T0 + 40)
  s = applyEvent(s, ev('tool.complete', { tool_id: 'call-2', name: 'terminal' }), T0 + 50)
  return s
}
const toolsOf = s => s.items.filter(item => item.kind === 'tools').flatMap(item => item.tools)

test('the override listens for tool.output_risk (contract list)', () => {
  assert.ok(CONTRACT_EVENTS.includes('tool.output_risk'))
})

test('a risk frame marks its tool row; nothing else changes, nothing opens', () => {
  const before = liveTurn()
  const after = applyEvent(before, ev('tool.output_risk', RISK), T0 + 35)
  const [flagged, other] = toolsOf(after)
  assert.deepEqual(flagged.risk, { level: 'high', findings: ['prompt_injection', 'invisible_unicode_U+200B'] })
  assert.equal(other.risk, undefined)
  assert.equal(flagged.status, 'done', 'the row keeps its own state')
  assert.equal(after.busy, before.busy)
  assert.equal(after.items.length, before.items.length)
})

test('a low-risk, unknown-tool or id-less frame changes nothing; a repeat is idempotent', () => {
  const s = liveTurn()
  assert.equal(applyEvent(s, ev('tool.output_risk', { ...RISK, risk: 'low', findings: [] }), T0), s)
  assert.equal(applyEvent(s, ev('tool.output_risk', { ...RISK, tool_id: 'nope' }), T0), s)
  assert.equal(applyEvent(s, ev('tool.output_risk', { ...RISK, tool_id: '' }), T0), s)
  const once = applyEvent(s, ev('tool.output_risk', RISK), T0)
  const twice = applyEvent(once, ev('tool.output_risk', RISK), T0)
  assert.deepEqual(toolsOf(twice), toolsOf(once))
})

test('the turn\'s fold row counts the warnings, open or closed', () => {
  const s = applyEvent(liveTurn(), ev('tool.output_risk', RISK), T0)
  const items = [...s.items, { kind: 'assistant', id: 'a1', text: 'done', at: T0 + 60 }]
  const closed = withTurnWork(items, { busy: false })
  const fold = closed.find(item => item.kind === 'work-fold')
  assert.equal(fold.warnings, 1)
  const plain = withTurnWork([{ kind: 'user', id: 'u', text: 'x', at: T0 }, { kind: 'tools', id: 'g', at: T0, tools: [{ id: 't', name: 'terminal', label: 'Ran', status: 'done' }] }], {})
  assert.equal(plain.find(item => item.kind === 'work-fold').warnings, undefined, 'no chip without a warning')
})

test('the tooltip gives Hermes\'s reasons in plain words, never the output', () => {
  const risk = riskFromPayload(RISK)
  const tip = riskTooltip(risk)
  assert.match(tip, /high risk/)
  assert.match(tip, /tries to override the bot's instructions/)
  assert.match(tip, /hidden character \(U\+200B\)/)
  assert.match(tip, /nothing was blocked/)
  assert.equal(findingText('some_new_id'), 'some new id', 'an unknown id reads as its own words')
  assert.equal(riskChipLabel(1), '⚠ 1 warning')
  assert.equal(riskChipLabel(3), '⚠ 3 warnings')
})

test('a history re-read at the end of the turn keeps the badge (same tool id)', () => {
  const live = applyEvent(liveTurn(), ev('tool.output_risk', RISK), T0).items
  const stored = [
    { kind: 'user', id: 'h:1', text: 'read this page', at: T0 },
    { kind: 'tools', id: 'h:2', at: T0 + 20, tools: [{ id: 'call-1', name: 'web_extract', label: 'Read', status: 'done' }, { id: 'call-2', name: 'terminal', label: 'Ran', status: 'done' }] },
    { kind: 'assistant', id: 'h:3', text: 'done', at: T0 + 60 }
  ]
  const rebuilt = rebuildItems(live, stored, () => false)
  const tools = rebuilt.find(item => item.kind === 'tools').tools
  assert.equal(tools[0].risk.level, 'high')
  assert.equal(tools[1].risk, undefined)
  assert.equal(carryRisks([], stored), stored, 'nothing to carry: the same array')
})

test('render: a red badge with the tooltip on the row, and the chip on the fold line', { skip }, async t => {
  const { bundlePreview } = await import('../dev/bundle.mjs')
  const file = await bundlePreview()
  t.after(() => rmSync(dirname(file), { recursive: true, force: true }))
  const m = await import(pathToFileURL(file).href)
  const fold = m.renderItems([{ kind: 'work-fold', id: 'fold:x', foldKey: 'x', steps: 2, warnings: 2, workedMs: 30_000, open: false, running: false }])
  assert.match(fold, /class="gbo-risk-chip"[^>]*>⚠ 2 warnings</)
  const quiet = m.renderItems([{ kind: 'work-fold', id: 'fold:y', foldKey: 'y', steps: 2, workedMs: 30_000, open: false, running: false }])
  assert.doesNotMatch(quiet, /gbo-risk-chip/)
  const s = applyEvent(liveTurn(), ev('tool.output_risk', RISK), T0)
  const items = [...s.items, { kind: 'assistant', id: 'a1', text: 'done', at: T0 + 60 }]
  const html = m.render({ items, busy: false, showWork: true })
  assert.match(html, /class="gbo-risk-badge"[^>]*title="Hermes flagged this result \(high risk\)/)
  assert.match(html, /is-done has-detail is-flagged|is-done is-flagged/)
  assert.match(html, /gbo-risk-chip/, 'the tool group\'s own fold line carries the chip too')
  assert.doesNotMatch(html, /<details[^>]*open/, 'nothing is opened for the reader')
})
