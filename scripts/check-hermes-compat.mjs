// Real-source SDK check: the names the Computer viewer imports from
// @hermes/plugin-sdk are real exports of a Hermes checkout's
// apps/desktop/src/sdk/index.ts (esbuild reads the exports, following
// `export * from` re-exports), both built plugin.js files parse as ESM, and
// the focused-owner contract the Computer viewer binds with is still there.
//
//   node scripts/check-hermes-compat.mjs /path/to/hermes-agent
//
// Complements check-hermes-compat.py (a text check of every surface). Reads
// the checkout as text through esbuild only; never imports or runs Hermes
// code. esbuild comes from the checkout's apps/desktop/node_modules when it
// is installed there, else from grokbot-override's devDependencies
// (npm ci --prefix grokbot-override).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const root = process.argv[2]
if (!root) throw new Error('Usage: node scripts/check-hermes-compat.mjs /path/to/hermes-agent')

function loadEsbuild() {
  for (const base of [path.resolve(root, 'apps/desktop/package.json'), path.join(kit, 'grokbot-override/package.json')]) {
    try {
      return createRequire(base)('esbuild')
    } catch {
      /* next */
    }
  }
  throw new Error('esbuild not found: run npm ci --prefix grokbot-override')
}
const { build } = loadEsbuild()

const sdkPath = path.resolve(root, 'apps/desktop/src/sdk/index.ts')
assert.ok(fs.existsSync(sdkPath), `no SDK at ${sdkPath}`)
const exports = new Set()
const visited = new Set()
async function collectExports(file) {
  if (visited.has(file)) return
  visited.add(file)
  const result = await build({ entryPoints: [file], bundle: false, write: false, metafile: true, format: 'esm', logLevel: 'silent' })
  for (const name of Object.values(result.metafile.outputs)[0].exports) exports.add(name)
  const source = fs.readFileSync(file, 'utf8')
  for (const match of source.matchAll(/export \* from ['"]([^'"]+)['"]/g)) {
    assert.ok(match[1].startsWith('.'), `Unsupported SDK wildcard: ${match[1]}`)
    const base = path.resolve(path.dirname(file), match[1])
    const next = [base + '.ts', base + '.tsx', path.join(base, 'index.ts')].find(fs.existsSync)
    assert.ok(next, `Cannot resolve SDK re-export ${match[1]}`)
    await collectExports(next)
  }
}
await collectExports(sdkPath)

for (const plugin of ['computer-viewer', 'grokbot-override']) {
  const file = path.join(kit, plugin, 'plugin.js')
  const source = fs.readFileSync(file, 'utf8')
  let named = 0
  for (const match of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]@hermes\/plugin-sdk['"]/g)) {
    for (const name of match[1].split(',').map(x => x.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
      assert.ok(exports.has(name), `${plugin}: missing SDK export ${name}`)
      named += 1
    }
  }
  await build({ entryPoints: [file], bundle: false, write: false, format: 'esm', logLevel: 'silent' })
  console.log(`${plugin}: ${named} named SDK imports present, ESM syntax OK`)
}

const sdk = fs.readFileSync(sdkPath, 'utf8')
assert.match(sdk, /focusedSessionOwner: readonlyAtom<PluginFocusedSessionOwner \| null>/)
// Up to v1.0.0 the SDK declares the interface itself; newer Hermes makes it an
// alias of an interface the SDK imports from the app. Same shape either way.
let owner = { source: sdk, name: 'PluginFocusedSessionOwner' }
const alias = sdk.match(/export type PluginFocusedSessionOwner = (\w+)\s/)?.[1]
if (alias) {
  const from = [...sdk.matchAll(/import (?:type )?\{([^}]*)\} from '@\/([^']+)'/g)]
    .find(m => m[1].split(',').some(name => name.trim().replace(/^type /, '') === alias))?.[2]
  assert.ok(from, `Cannot find where the SDK imports ${alias} from`)
  const base = path.resolve(root, 'apps/desktop/src', from)
  const file = [base + '.ts', base + '.tsx', path.join(base, 'index.ts')].find(fs.existsSync)
  assert.ok(file, `Cannot resolve @/${from}`)
  owner = { source: fs.readFileSync(file, 'utf8'), name: alias }
}
assert.match(owner.source, new RegExp(`export interface ${owner.name} \\{\\s*connectionId: string\\s*profile: string`))
console.log('Focused owner contract OK (connectionId + profile)')
