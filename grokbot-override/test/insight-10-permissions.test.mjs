// Batch 43 item 10: Permissions in the bot's profile panel. The two lists
// (command_allowlist, approvals.deny) in plain English with the raw entry in
// a tooltip; add (with Hermes's own dry-run verdict) and remove, written to
// the bot's own config through stock's config REST, one change applied to
// the list the user saw (refused when it changed meanwhile); no restart.

import assert from 'node:assert/strict'
import { existsSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

import {
  allowLabel,
  applyChange,
  denyLabel,
  entryProblem,
  isPatternName,
  permissionsFrom,
  previewArgv,
  previewLine,
  readConfigRequest,
  writeAllowRequest,
  writeDenyRequest
} from '../src/core/permissions.js'
import { BOT } from './harness.mjs'

const ready = existsSync(new URL('../node_modules/esbuild', import.meta.url)) && existsSync(new URL('../node_modules/react-dom', import.meta.url))
const skip = !ready && 'dev dependencies not installed'
const SCOPE = { connectionId: 'home-server', profile: 'scholar' }

test('the lists come from config; a malformed list is not editable here', () => {
  assert.deepEqual(permissionsFrom({ command_allowlist: ['recursive delete', 'podman *'], approvals: { mode: 'manual', deny: ['git push --force*'] } }), {
    allow: ['recursive delete', 'podman *'],
    deny: ['git push --force*'],
    mode: 'manual'
  })
  assert.deepEqual(permissionsFrom({}).allow, [], 'missing = empty')
  assert.equal(permissionsFrom({ command_allowlist: 'recursive delete' }).allow, null, 'a legacy string is left to Hermes')
  assert.equal(permissionsFrom({ approvals: { deny: [1] } }).deny, null)
})

test('plain-English labels: Hermes pattern names, globs and exact commands', () => {
  assert.equal(isPatternName('recursive delete'), true)
  assert.equal(isPatternName('recursive delete (long flag)'), true)
  assert.equal(isPatternName('podman *'), false)
  assert.equal(isPatternName('rm -rf build'), false)
  assert.equal(allowLabel('recursive delete'), 'Any “recursive delete” command (approved with Always)')
  assert.equal(allowLabel('podman *'), 'Commands like “podman *”')
  assert.equal(allowLabel('rm -rf build'), 'The command “rm -rf build”')
  assert.equal(denyLabel('git push --force*'), 'Commands like “git push --force*”')
})

test('writes: stock\'s config REST on the bot\'s scope, one list each, replacing the list', () => {
  assert.deepEqual(readConfigRequest(SCOPE), { connectionId: 'home-server', profile: 'scholar', priority: 'foreground', path: '/api/config' })
  assert.deepEqual(writeAllowRequest(SCOPE, ['a']).body, { config: { command_allowlist: ['a'] } })
  assert.deepEqual(writeDenyRequest(SCOPE, ['b']).body, { config: { approvals: { deny: ['b'] } } })
  assert.equal(writeDenyRequest(SCOPE, []).method, 'PUT')
  assert.deepEqual(applyChange(['a', 'b'], { op: 'add', entry: ' c ' }), ['a', 'b', 'c'])
  assert.deepEqual(applyChange(['a', 'b'], { op: 'add', entry: 'a' }), ['a', 'b'])
  assert.deepEqual(applyChange(['a', 'b'], { op: 'remove', entry: 'a' }), ['b'])
  assert.equal(entryProblem(['a'], 'a'), 'Already on the list')
  assert.equal(entryProblem([], ' '), 'Type a command or pattern')
  assert.equal(entryProblem([], 'x\ny'), 'One line per rule')
})

test('preview: Hermes\'s own dry run (approvals test --json), read in plain words', () => {
  assert.deepEqual(previewArgv('scholar', ' rm -rf build '), ['--profile', 'scholar', 'approvals', 'test', '--json', '--', 'rm -rf build'])
  const json = verdict => JSON.stringify({ command: 'x', env_type: 'local', verdict, exit_code: 2, rule: 'recursive delete', detail: '', normalized_variants: [] })
  assert.equal(previewLine(json('ask-approval')), 'Today Hermes asks before this (“recursive delete”).')
  assert.match(previewLine(json('hardline-deny')), /always blocks this/)
  assert.match(previewLine(json('user-deny')), /Always blocked/)
  assert.equal(previewLine('not json'), '')
})

async function bundle(t) {
  const { bundlePreview } = await import('../dev/bundle.mjs')
  const file = await bundlePreview('dev/insight-entry.tsx')
  t.after(() => rmSync(dirname(file), { recursive: true, force: true }))
  return import(pathToFileURL(file).href)
}

test('actions: a change re-reads the list; one saved meanwhile is kept (the change is refused, then retried)', { skip }, async t => {
  const m = await bundle(t)
  t.after(() => delete globalThis.window)
  m.insightApi.resetInsight()
  let disk = { command_allowlist: ['recursive delete'], approvals: { mode: 'manual', deny: [] } }
  const calls = []
  globalThis.window = {
    hermesDesktop: {
      api: async request => {
        calls.push(request)
        if (request.method === 'PUT') {
          disk = { ...disk, ...request.body.config, approvals: { ...disk.approvals, ...(request.body.config.approvals || {}) } }
          return { ok: true }
        }
        return disk
      }
    }
  }
  await m.insightApi.loadPermissions(BOT)
  // An "Always" approval lands on disk after the panel read it.
  disk = { ...disk, command_allowlist: [...disk.command_allowlist, 'git force push'] }
  await assert.rejects(m.insightApi.changePermission(BOT, 'allow', 'add', 'podman *'), /This list changed, reloaded — try again/)
  assert.deepEqual(disk.command_allowlist, ['recursive delete', 'git force push'], 'nothing written; the section reloaded')
  await m.insightApi.changePermission(BOT, 'allow', 'add', 'podman *')
  assert.deepEqual(disk.command_allowlist, ['recursive delete', 'git force push', 'podman *'])
  assert.ok(calls.every(c => c.connectionId === 'home-server' && c.profile === 'scholar'), 'every call on the bot\'s own scope')
  await m.insightApi.changePermission(BOT, 'deny', 'add', 'git push --force*')
  assert.deepEqual(disk.approvals.deny, ['git push --force*'])
  await m.insightApi.changePermission(BOT, 'allow', 'remove', 'recursive delete')
  assert.deepEqual(disk.command_allowlist, ['git force push', 'podman *'])
  const state = m.insightApi.insight.get()[m.insightApi.sectionKey('permissions', BOT)]
  assert.match(state.note, /No restart needed/)
  assert.ok(!calls.some(c => /restart|reload/.test(String(c.path))), 'nothing restarts')
})

test('render: two plain lists with the raw entry in a tooltip; collapsed shows the count', { skip }, async t => {
  const m = await bundle(t)
  const data = { allow: ['recursive delete', 'podman *'], deny: ['git push --force*'], mode: 'manual' }
  const closed = m.renderSection('permissions', BOT, { status: 'ready', data }, { open: false })
  assert.match(closed, /Permissions<\/span><span class="gbo-insight-count">3</)
  const html = m.renderSection('permissions', BOT, { status: 'ready', data })
  assert.match(html, /Allowed without asking/)
  assert.match(html, /Always blocked/)
  assert.match(html, /title="command_allowlist entry in config.yaml: recursive delete"[^>]*>.*Any “recursive delete” command/)
  assert.match(html, /title="approvals.deny rule in config.yaml: git push --force\*"/)
  assert.match(html, /aria-label="Remove Commands like “podman \*”"/)
  const down = m.renderSection('permissions', BOT, { status: 'error', kind: 'unreachable', detail: 'x' })
  assert.match(down, /Can’t reach this bot/)
  assert.doesNotMatch(down, /recursive delete/)
})

test('the profile panel carries Permissions right under the approval mode', { skip }, async t => {
  const { bundlePreview } = await import('../dev/bundle.mjs')
  const file = await bundlePreview()
  t.after(() => rmSync(dirname(file), { recursive: true, force: true }))
  const m = await import(pathToFileURL(file).href)
  const html = m.render({ panelOpen: true, busy: false })
  assert.ok(html.indexOf('gbo-insight is-permissions') > html.indexOf('gbo-model-section'))
})
