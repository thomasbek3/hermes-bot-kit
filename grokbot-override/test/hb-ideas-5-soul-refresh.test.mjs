// Ideas from dantemoon1/hermes-bot (MIT), item 5: a personality (SOUL)
// saved through profiles.configure applies from the Bot Chat's next turn:
// `cli.exec ["--profile", <backend profile>, "sessions", "refresh-prompts",
// "--session", <chat id>, "--json"]` on the bot's own route (Hermes
// hermes_cli/sessions_cmd.py _cmd_refresh_prompts). Where cli.exec or the
// subcommand is missing, nothing happens (today's behaviour).

import assert from 'node:assert/strict'
import { existsSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

import { refreshChatPrompt, refreshPromptsArgv } from '../src/core/profileConfig.js'

const ready = existsSync(new URL('../node_modules/esbuild', import.meta.url)) && existsSync(new URL('../node_modules/react-dom', import.meta.url))
const skip = !ready && 'dev dependencies not installed'

const flush = () => new Promise(resolve => setImmediate(resolve))
const settle = async (n = 10) => {
  for (let i = 0; i < n; i += 1) await flush()
}

const remote = (name, extra = {}) => ({
  name,
  remoteSource: true,
  sourceScoped: true,
  connectionId: 'mini',
  connectionKind: 'ssh',
  route: { connectionId: 'mini', mode: 'remote', profile: name, targetProfile: name },
  canonical_session: { id: `${name}-root`, resolved_id: `${name}-tip` },
  ...extra
})

let shared = null
async function load(t) {
  if (!shared) {
    const { bundlePreview } = await import('../dev/bundle.mjs')
    const file = await bundlePreview()
    const mod = await import(pathToFileURL(file).href)
    const stored = {}
    const ctx = {
      storage: { get: (k, f) => (k === 'enabled' ? false : k in stored ? stored[k] : f), set: (k, v) => (stored[k] = v) },
      onEvent: () => () => undefined,
      setTimeout: () => () => undefined
    }
    mod.appApi.start(ctx)
    shared = { ...mod, file, stored, host: mod.fakeSdk.host }
    process.on('exit', () => rmSync(dirname(file), { recursive: true, force: true }))
  }
  const { host, rosterStoresApi, appApi } = shared
  // a fresh fake gateway per test
  const calls = []
  const handlers = {}
  const answer = async (method, params, route) => {
    calls.push({ method, params, route })
    const h = handlers[method]
    if (h) return h(params, route)
    return {}
  }
  host.request = (method, params) => answer(method, params, null)
  host.requestProfile = (route, method, params) => answer(method, params, route)
  host.agents = async () => ({ agents: [], sources: [] })
  rosterStoresApi.roster2.metaWrites.set({})
  rosterStoresApi.roster2.attention.set({})
  rosterStoresApi.roster2.dialog.set(null)
  appApi.app.roster.set(s => ({ ...s, rows: [], localMeta: {}, origin: 'own', updatedAt: Date.now() }))
  t.after(() => {
    for (const key of ['deleteProfile', 'newChat', 'openSession', 'dropLeftoverProfilePrefs']) delete host[key]
    delete globalThis.window
  })
  return { ...shared, calls, handlers }
}


test('the argv: plain ids only', () => {
  assert.deepEqual(refreshPromptsArgv('scout', '20261202_101500_ab12'), ['--profile', 'scout', 'sessions', 'refresh-prompts', '--session', '20261202_101500_ab12', '--json'])
  for (const [profile, id] of [['scout', ''], ['', 'abc'], ['-x', 'abc'], ['scout', '--all'], ['scout', 'a b'], ['scout', 'a;rm'], ['sc out', 'abc'], ['scout', 'x'.repeat(129)]]) {
    assert.equal(refreshPromptsArgv(profile, id), null, `${profile} ${id}`)
  }
})

test('refreshChatPrompt: refreshed on exit 0; skipped (never thrown) when blocked, failing, missing or unserved', async () => {
  const bot = { name: 'scout' }
  const calls = []
  const ok = await refreshChatPrompt(async (b, method, params) => (calls.push({ method, params }), { blocked: false, code: 0, output: '{"epoch": 3}' }), bot, { chatId: 'c-1', profile: 'scout' })
  assert.equal(ok, 'refreshed')
  assert.deepEqual(calls, [{ method: 'cli.exec', params: { argv: ['--profile', 'scout', 'sessions', 'refresh-prompts', '--session', 'c-1', '--json'], timeout: 30 } }])
  for (const answer of [
    async () => ({ blocked: true, code: -1, output: '' }),
    async () => ({ blocked: false, code: 2, output: "invalid choice: 'refresh-prompts'" }),
    async () => {
      throw Object.assign(new Error('unknown method: cli.exec'), { code: -32601 })
    }
  ]) {
    assert.equal(await refreshChatPrompt(answer, bot, { chatId: 'c-1', profile: 'scout' }), 'skipped')
  }
  let asked = false
  assert.equal(await refreshChatPrompt(async () => ((asked = true), {}), bot, { chatId: '', profile: 'scout' }), 'skipped')
  assert.equal(asked, false, 'no chat: nothing asked')
})

const remoteBot = (name, target) => ({
  name,
  remoteSource: true,
  sourceScoped: true,
  connectionId: 'mini',
  connectionKind: 'ssh',
  route: { connectionId: 'mini', mode: 'remote', profile: name, targetProfile: target },
  canonical_session: { id: `${name}-root`, resolved_id: `${name}-tip` }
})

test('P6 a SOUL save refreshes the Bot Chat prompt on the bot\'s own route, with the backend profile name', { skip }, async t => {
  const { rosterApi, appApi, calls, handlers } = await load(t)
  const bot = remoteBot('scout', 'scout-backend')
  handlers['profiles.list'] = () => ({ profiles: [], bot_mode_protocol: true })
  handlers['profiles.configure'] = () => ({ ok: true, applied: { soul: true } })
  handlers['cli.exec'] = () => ({ blocked: false, code: 0, output: '{}' })
  const res = await rosterApi.saveAdvanced(bot, { loaded: true, soul: 'You are calm.', skills: [], toolsets: [], mcp: [], dirtySoul: true })
  await settle()
  assert.ok(res.ok)
  const exec = calls.filter(c => c.method === 'cli.exec')
  assert.equal(exec.length, 1)
  assert.deepEqual(exec[0].params.argv, ['--profile', 'scout-backend', 'sessions', 'refresh-prompts', '--session', 'scout-root', '--json'])
  assert.equal(exec[0].route.connectionId, 'mini', 'on the bot\'s own connection')

  // The open chat's stored id wins when this bot is open.
  calls.length = 0
  appApi.app.chat.set({ bot, storedId: 'scout-tip', chat: { items: [] } })
  await rosterApi.saveAdvanced(bot, { loaded: true, soul: 'You are bold.', skills: [], toolsets: [], mcp: [], dirtySoul: true })
  await settle()
  assert.deepEqual(calls.filter(c => c.method === 'cli.exec')[0].params.argv.slice(-2), ['scout-tip', '--json'])
  appApi.app.chat.set(null)

  // No SOUL change, or a SOUL write that failed: nothing refreshed.
  calls.length = 0
  handlers['profiles.configure'] = () => ({ ok: false, applied: { soul: false } })
  await rosterApi.saveAdvanced(bot, { loaded: true, soul: 'x', skills: [], toolsets: [], mcp: [], dirtySoul: true })
  handlers['profiles.configure'] = () => ({ ok: true, applied: { model: true } })
  await rosterApi.saveAdvanced(bot, { loaded: true, provider: 'p', model: 'm', soul: '', skills: [], toolsets: [], mcp: [], dirtyModel: true })
  await settle()
  assert.equal(calls.filter(c => c.method === 'cli.exec').length, 0)

  // A gateway without cli.exec: the save still succeeds, quietly.
  handlers['profiles.configure'] = () => ({ ok: true, applied: { soul: true } })
  handlers['cli.exec'] = () => {
    throw Object.assign(new Error('unknown method'), { code: -32601 })
  }
  const quiet = await rosterApi.saveAdvanced(bot, { loaded: true, soul: 'y', skills: [], toolsets: [], mcp: [], dirtySoul: true })
  await settle()
  assert.ok(quiet.ok)
})
