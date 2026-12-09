// Review round 1, P2: Hermes's POST /api/webhooks is an upsert
// (hermes_cli/web_routers/ops.py:209-262 writes the route under its
// normalised name whether or not one exists), so creating a trigger with a
// name already taken would silently replace that route and its secret. The
// override refuses it: in the form against the list on screen, and again
// against a fresh read of the list right before the POST.

import assert from 'node:assert/strict'
import { existsSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

import { emptyTriggerForm, triggerFormProblem, triggerNameTaken } from '../src/core/triggers.js'
import { BOT } from './harness.mjs'

const ready = existsSync(new URL('../node_modules/esbuild', import.meta.url)) && existsSync(new URL('../node_modules/react-dom', import.meta.url))
const skip = !ready && 'dev dependencies not installed'

test('a name that normalises to an existing route is taken (Hermes: trim, lowercase, spaces → hyphens)', () => {
  const routes = [{ name: 'deploy-hook' }]
  assert.equal(triggerNameTaken(routes, ' Deploy Hook '), true)
  assert.equal(triggerNameTaken(routes, 'deploy-hook-2'), false)
  assert.equal(triggerFormProblem({ ...emptyTriggerForm(), name: 'DEPLOY-HOOK' }, routes), 'A trigger named “deploy-hook” already exists. Pick another name.')
  assert.equal(triggerFormProblem({ ...emptyTriggerForm(), name: 'other' }, routes), '')
})

test('create re-reads the list right before the POST and never replaces a route made meanwhile', { skip }, async t => {
  const { bundlePreview } = await import('../dev/bundle.mjs')
  const file = await bundlePreview('dev/insight-entry.tsx')
  t.after(() => rmSync(dirname(file), { recursive: true, force: true }))
  const m = await import(pathToFileURL(file).href)
  t.after(() => delete globalThis.window)
  m.insightApi.resetInsight()
  let subscriptions = []
  const calls = []
  globalThis.window = {
    hermesDesktop: {
      api: async request => {
        calls.push(request)
        if (request.method === 'POST') return { name: request.body.name, secret: 'new-secret', url: 'http://h/x' }
        return { enabled: true, base_url: 'http://h', subscriptions }
      }
    }
  }
  await m.insightApi.loadTriggers(BOT)
  // Someone else makes "deploy-hook" after the panel listed the routes.
  subscriptions = [{ name: 'deploy-hook', enabled: true, secret_set: true }]
  await assert.rejects(m.insightApi.createTrigger(BOT, { ...emptyTriggerForm(), name: 'Deploy Hook' }), err => err.code === 'GBO_TRIGGER_EXISTS' && /already exists/.test(err.message))
  assert.equal(calls.filter(c => c.method === 'POST').length, 0, 'no POST: the existing route and its secret are untouched')
  // A free name still goes through, on the bot's own scope.
  const made = await m.insightApi.createTrigger(BOT, { ...emptyTriggerForm(), name: 'release-hook' })
  assert.equal(made.secret, 'new-secret')
  const post = calls.find(c => c.method === 'POST')
  assert.equal(post.body.name, 'release-hook')
  assert.equal(post.connectionId, 'home-server')
})
