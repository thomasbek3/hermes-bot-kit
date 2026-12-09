// The spacing pass (measured against Rakazo's chat markdown, values only):
// a bold label line reads as a small section head (more room above, its list
// close below), list items breathe, inline code is a chip with a hairline
// edge, code blocks have an edge, and a structured reply gets a roomier
// bubble while a quick texting reply keeps the tight one. The bubble's max
// width already matches Rakazo's (39rem) at Hermes's zoom and stays.

import assert from 'node:assert/strict'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const SRC = readFileSync(new URL('../src/ui/styles-adapt.ts', import.meta.url), 'utf8')
const ready = existsSync(new URL('../node_modules/esbuild', import.meta.url)) && existsSync(new URL('../node_modules/react-dom', import.meta.url))

const rule = selector => {
  const at = SRC.indexOf(`${selector} {`)
  assert.ok(at >= 0, `rule: ${selector}`)
  return SRC.slice(at, SRC.indexOf('}', at) + 1)
}

test('spacing: list items 4px apart; a bold label or heading has room above and sits close to its list', () => {
  assert.match(rule('.md .aui-md li + li'), /margin-top: 4px/)
  assert.match(rule('.md .aui-md > * + :is(p:has(> strong:first-child), h1, h2, h3, h4, h5, h6)'), /margin-top: 14px/)
  assert.match(rule('.md .aui-md :is(p:has(> strong:first-child), h1, h2, h3, h4, h5, h6) + :is(ul, ol)'), /margin-top: 5px/)
  // The base rhythm stays: 10px between blocks, a 22px list indent.
  assert.match(SRC, /\{ margin-top: 10px; \}/)
  assert.match(rule('.md .aui-md :is(ul, ol)'), /padding-left: 22px/)
})

test('spacing: inline code is an edged chip; code blocks have an edge; structured replies get a roomier bubble', () => {
  const chip = rule('.md .aui-md :not(pre) > code')
  assert.match(chip, /background: var\(--color-code-block\)/)
  assert.match(chip, /box-shadow: var\(--color-border-tertiary\) 0 0 0 1px inset/)
  assert.match(chip, /padding: 1px 5px; border-radius: 5px/)
  assert.match(rule('.gbo-code'), /border-radius: 12px;[^}]*box-shadow: var\(--color-border-tertiary\) 0 0 0 1px inset/)
  assert.match(rule('.bubble.is-agent:has(.md :is(ul, ol, table, blockquote, .gbo-code))'), /padding: 10px 14px/)
  assert.doesNotMatch(SRC, /\.bubble\.is-user[^{]*\{[^}]*padding: 10px 14px/, 'your bubbles keep their look')
})

test('spacing: the rules ship in the override stylesheet, scoped', { skip: !ready && 'dev dependencies not installed' }, async t => {
  const { bundlePreview } = await import('../dev/bundle.mjs')
  const file = await bundlePreview()
  t.after(() => rmSync(dirname(file), { recursive: true, force: true }))
  const { CSS } = await import(pathToFileURL(file).href)
  assert.ok(CSS.includes(':has(> strong:first-child)'), 'the label rule is in the stylesheet')
  assert.ok(CSS.includes('box-decoration-break: clone'), 'the chip rule is in the stylesheet')
})
