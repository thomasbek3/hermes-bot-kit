// Hermes v0.23.4+ approval kinds: a sandbox's folder (`access`) and site (`network`) requests,
// and #158289's schedule cards. Before this, every kind drew as "May I run this?" with a blank
// command and "dangerous command".

import assert from 'node:assert/strict'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

import { approvalFromPayload, approvalTitle, choiceLabel, nameText, reconcilePending } from '../src/core/approvals.js'
import { applyEvent, initialChatState } from '../src/core/reducer.js'
import { createChatController } from '../src/core/session.js'
import { BOT, gateway } from './harness.mjs'

const FIX = JSON.parse(readFileSync(new URL('./fixtures/approvals.json', import.meta.url), 'utf8'))

test('folder request: kind, path, access level and risk survive; no "this session"; Allow wording', () => {
  const a = approvalFromPayload(FIX.access)
  assert.equal(a.approvalKind, 'access')
  assert.deepEqual(a.target, { path: '/Users/me/Projects/trip', access: 'read_write' })
  assert.equal(a.risk, 'Hermes can change and delete files here.')
  assert.deepEqual(a.choices, ['once', 'always', 'deny'])
  assert.equal(a.description, '', 'never "dangerous command" on a folder card')
  assert.equal(approvalTitle(a), 'Folder access needed')
  assert.equal(choiceLabel(a, 'once'), 'Allow')
  assert.equal(choiceLabel(a, 'always'), 'Always allow')
})

test('site request: host and label; a request naming no site can only be denied', () => {
  const a = approvalFromPayload(FIX.network)
  assert.equal(approvalTitle(a), 'Website access needed')
  assert.deepEqual(a.target, { host: 'api.github.com', label: 'GitHub API' })
  const none = approvalFromPayload(FIX.network_no_host)
  assert.equal(none.target, undefined)
  assert.deepEqual(none.choices, ['deny'])
})

test('schedule and unknown kinds', () => {
  const s = approvalFromPayload(FIX.schedule)
  assert.equal(approvalTitle(s), 'Schedule this job?')
  assert.equal(approvalTitle({ approvalKind: 'schedule_edit' }), 'Change this job?')
  assert.deepEqual(s.choices, ['once', 'always', 'deny'])
  const u = approvalFromPayload(FIX.unknown_kind)
  assert.equal(u.approvalKind, 'command', 'unknown kinds read as a command, never a blank card')
  assert.equal(approvalTitle(u), 'May I run this?')
  assert.equal(approvalTitle(approvalFromPayload(FIX.approval)), 'May I run this?')
})

test('names and the risk line cannot hide characters (stock Desktop escapes)', () => {
  assert.equal(nameText('/tmp/a‮b'), '/tmp/a\\u202eb')
  assert.equal(nameText(' x '), '␣x␣')
  assert.equal(nameText('   '), '')
  for (const ch of [' ', 'ㅤ', '⠀', ' ', ' ', '️', '␣']) assert.ok(!nameText(`a${ch}b`).includes(ch), `escaped U+${ch.codePointAt(0).toString(16)}`)
  assert.equal(nameText('a\u{e0041}b'), 'a\\U000e0041b', 'tag characters above U+FFFF')
  const a = approvalFromPayload({ ...FIX.access, risk: 'ok‮evil' })
  assert.equal(a.risk, 'ok\\u202eevil')
})

test('a folder card outlives its turn while approval.pending lists it; commands still close', async () => {
  let pending = [FIX.access, FIX.approval]
  const gw = gateway({ 'approval.pending': () => ({ approvals: pending }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  gw.emit({ type: 'message.start', session_id: 'rt-1', payload: {} })
  await gw.runTimers()
  gw.emit({ type: 'message.complete', session_id: 'rt-1', payload: { text: 'Waiting on you.' } })
  const items = () => chat.get().chat.items.filter(i => i.kind === 'approval')
  assert.equal(items().find(i => i.requestId === 'req-access-1').status, 'pending', 'folder card stays')
  assert.equal(items().find(i => i.requestId === 'req-approval-1').status, 'cancelled', 'command card closes')
  const before = gw.calls.filter(c => c.method === 'approval.pending').length
  await gw.runTimers()
  assert.ok(gw.calls.filter(c => c.method === 'approval.pending').length > before, 'still reads the queue between turns')
  pending = []
  await gw.runTimers()
  assert.equal(items().find(i => i.requestId === 'req-access-1').status, 'resolved', 'settled once the queue drops it')
  const after = gw.calls.filter(c => c.method === 'approval.pending').length
  await gw.runTimers()
  assert.equal(gw.calls.filter(c => c.method === 'approval.pending').length, after, 'polling stops when nothing waits')
})

test('a site request between turns is shown and kept up to date', async () => {
  let pending = [FIX.network]
  const gw = gateway({ 'approval.pending': () => ({ approvals: pending }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  gw.emit({ type: 'approval.request', session_id: 'rt-1', payload: FIX.network })
  await gw.runTimers()
  assert.equal(chat.get().chat.items.find(i => i.kind === 'approval').status, 'pending')
  pending = []
  await gw.runTimers()
  assert.equal(chat.get().chat.items.find(i => i.kind === 'approval').status, 'resolved')
})

test('kind reaches the chat through the event and the pending queue', () => {
  const state = applyEvent(initialChatState(), { type: 'approval.request', session_id: 'rt-1', payload: FIX.access })
  assert.equal(state.items[0].kind, 'approval', 'the item kind is not overwritten by the approval kind')
  assert.equal(state.items[0].approvalKind, 'access')
  assert.equal(state.items[0].target.path, '/Users/me/Projects/trip')
  const items = reconcilePending([], [FIX.network])
  assert.equal(items[0].target.host, 'api.github.com')
})

const ready = existsSync(new URL('../node_modules/esbuild', import.meta.url)) && existsSync(new URL('../node_modules/react-dom', import.meta.url))

test('the card draws each kind', { skip: !ready && 'dev dependencies not installed' }, async t => {
  const { bundlePreview } = await import('../dev/bundle.mjs')
  const file = await bundlePreview('dev/approval-kinds-entry.tsx')
  t.after(() => rmSync(dirname(file), { recursive: true, force: true }))
  const { renderApproval } = await import(pathToFileURL(file).href)

  const folder = renderApproval(FIX.access)
  for (const text of ['Folder access needed', '/Users/me/Projects/trip', 'Read and write', 'Hermes can change and delete files here.', '>Allow<', 'Always allow', 'Deny', 'until the sandbox is switched off'])
    assert.ok(folder.includes(text), `folder card missing: ${text}`)
  for (const text of ['May I run this?', 'dangerous command', 'Allow this session', 'Allow once']) assert.ok(!folder.includes(text), `folder card has: ${text}`)

  const site = renderApproval(FIX.network)
  for (const text of ['Website access needed', 'GitHub API', 'api.github.com']) assert.ok(site.includes(text), `site card missing: ${text}`)

  const none = renderApproval(FIX.network_no_host)
  assert.ok(none.includes('names no site'))
  assert.ok(!none.includes('>Allow<'))

  const sched = renderApproval(FIX.schedule)
  assert.ok(sched.includes('Schedule this job?') && sched.includes('Every weekday at 9:00'))

  const cmd = renderApproval(FIX.approval)
  assert.ok(cmd.includes('May I run this?') && cmd.includes('rm -rf ./build') && cmd.includes('Allow once'))

  const answered = renderApproval(FIX.access, { status: 'answered', answer: 'once' })
  assert.ok(answered.includes('✓ ') && answered.includes('Allow'))
})
