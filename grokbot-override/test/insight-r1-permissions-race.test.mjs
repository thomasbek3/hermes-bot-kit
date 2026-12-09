// Review round 1, P1: a permission change must never write back an entry
// that was removed meanwhile. Hermes v1.0.0 has no one-entry write under its
// config lock (PUT /api/config replaces the list, config_env.py:177-193), so
// a change is based on the list the user saw, re-reads right before the PUT
// and is refused when the list changed; changes to one bot run one at a time.

import assert from 'node:assert/strict'
import { existsSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

import { LIST_CHANGED, sameList } from '../src/core/permissions.js'
import { BOT } from './harness.mjs'

const ready = existsSync(new URL('../node_modules/esbuild', import.meta.url)) && existsSync(new URL('../node_modules/react-dom', import.meta.url))
const skip = !ready && 'dev dependencies not installed'

async function bundle(t) {
  const { bundlePreview } = await import('../dev/bundle.mjs')
  const file = await bundlePreview('dev/insight-entry.tsx')
  t.after(() => rmSync(dirname(file), { recursive: true, force: true }))
  return import(pathToFileURL(file).href)
}

/** A bot config on "disk": GETs answer at once, a PUT lands a moment later. */
function fakeConfig(initial) {
  const state = { disk: structuredClone(initial), puts: [] }
  globalThis.window = {
    hermesDesktop: {
      api: async request => {
        if (request.method === 'PUT') {
          state.puts.push(structuredClone(request.body.config))
          await new Promise(resolve => setTimeout(resolve, 5))
          const config = request.body.config
          state.disk = {
            ...state.disk,
            ...('command_allowlist' in config ? { command_allowlist: config.command_allowlist } : {}),
            approvals: { ...state.disk.approvals, ...(config.approvals || {}) }
          }
          return { ok: true }
        }
        return structuredClone(state.disk)
      }
    }
  }
  return state
}

test('sameList is an exact, ordered comparison', () => {
  assert.equal(sameList(['a', 'b'], ['a', 'b']), true)
  assert.equal(sameList(['a', 'b'], ['b', 'a']), false)
  assert.equal(sameList(['a'], ['a', 'b']), false)
  assert.equal(sameList(null, []), false)
})

test('an add clicked while a removal is in flight never restores the removed entry', { skip }, async t => {
  const m = await bundle(t)
  t.after(() => delete globalThis.window)
  m.insightApi.resetInsight()
  const config = fakeConfig({ command_allowlist: ['rm -rf build', 'podman *'], approvals: { mode: 'manual', deny: [] } })
  await m.insightApi.loadPermissions(BOT)
  const removal = m.insightApi.changePermission(BOT, 'allow', 'remove', 'rm -rf build')
  const add = m.insightApi.changePermission(BOT, 'allow', 'add', 'npm install')
  await removal
  await assert.rejects(add, err => err.message === LIST_CHANGED)
  assert.deepEqual(config.disk.command_allowlist, ['podman *'], 'the revoked entry stays revoked')
  assert.ok(config.puts.every(put => !(put.command_allowlist || []).includes('rm -rf build')), 'no write ever carried it back')
  const shown = m.insightApi.insight.get()[m.insightApi.sectionKey('permissions', BOT)].data.allow
  assert.deepEqual(shown, ['podman *'], 'the section shows the list as it is now')
  // The retry, based on what is shown now, goes through.
  await m.insightApi.changePermission(BOT, 'allow', 'add', 'npm install')
  assert.deepEqual(config.disk.command_allowlist, ['podman *', 'npm install'])
})

test('a list changed elsewhere since it was shown: nothing is written, the section reloads', { skip }, async t => {
  const m = await bundle(t)
  t.after(() => delete globalThis.window)
  m.insightApi.resetInsight()
  const config = fakeConfig({ command_allowlist: ['recursive delete'], approvals: { mode: 'manual', deny: ['git push --force*'] } })
  await m.insightApi.loadPermissions(BOT)
  // Someone else removes the deny rule after the panel read it.
  config.disk = { ...config.disk, approvals: { ...config.disk.approvals, deny: [] } }
  await assert.rejects(m.insightApi.changePermission(BOT, 'deny', 'add', 'curl *'), err => err.message === LIST_CHANGED)
  assert.equal(config.puts.length, 0, 'nothing written over a list the user did not see')
  assert.deepEqual(config.disk.approvals.deny, [], 'the removal elsewhere is kept')
  assert.deepEqual(m.insightApi.insight.get()[m.insightApi.sectionKey('permissions', BOT)].data.deny, [])
})
