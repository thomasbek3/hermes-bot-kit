// Batch 43 item 4: (a) your bubbles render Markdown through the same
// owner-safe renderer as bot replies (media off, preview-only), keeping your
// line breaks and the bubble's colours; (b) the override's actions are
// listed in Hermes's shortcuts panel (⌘/, KEYBINDS_AREA KeybindContribution).

import assert from 'node:assert/strict'
import { existsSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

import { keepLineBreaks, looksLikeMarkdown } from '../src/core/userMarkdown.js'
import { bootPlugin, READY } from './loader-boot.mjs'

const ready = existsSync(new URL('../node_modules/esbuild', import.meta.url)) && existsSync(new URL('../node_modules/react-dom', import.meta.url))
const skip = !ready && 'dev dependencies not installed'

test('only text with something to draw goes through Markdown', () => {
  assert.equal(looksLikeMarkdown('see you at 5'), false)
  assert.equal(looksLikeMarkdown('this is **important**'), true)
  assert.equal(looksLikeMarkdown('> quoted'), true)
  assert.equal(looksLikeMarkdown('- one\n- two'), true)
  assert.equal(looksLikeMarkdown('1. first'), true)
  assert.equal(looksLikeMarkdown('run `ls`'), true)
  assert.equal(looksLikeMarkdown('https://example.com/a'), true)
})

test('typed line breaks become hard breaks, never inside a code fence or on blank lines', () => {
  assert.equal(keepLineBreaks('first\nsecond'), 'first  \nsecond')
  assert.equal(keepLineBreaks('para one\n\npara two'), 'para one\n\npara two')
  assert.equal(keepLineBreaks('```\na\nb\n```'), '```\na\nb\n```')
  assert.equal(keepLineBreaks('look:\n```js\nx()\n```\nafter'), 'look:\n```js\nx()\n```\nafter')
  assert.equal(keepLineBreaks('a\r\nb'), 'a  \nb')
})

test('render: a user bubble with markdown uses the safe renderer; plain text stays plain', { skip }, async t => {
  const { bundlePreview } = await import('../dev/bundle.mjs')
  const file = await bundlePreview()
  t.after(() => rmSync(dirname(file), { recursive: true, force: true }))
  const m = await import(pathToFileURL(file).href)
  const items = [
    { kind: 'user', id: 'u1', text: 'please **check** this\n- one\n- two', at: Date.now() },
    { kind: 'user', id: 'u2', text: 'just plain words', at: Date.now() },
    { kind: 'user', id: 'u3', text: 'open /Users/you/secret.png and `ls`', at: Date.now() }
  ]
  const html = m.render({ items, busy: false })
  const bubbles = html.split('bubble is-user').slice(1)
  assert.equal(bubbles.length, 3)
  assert.match(bubbles[0], /class="md gbo-user-md"/)
  assert.match(bubbles[0], /data-media="false"[^>]*data-preview-only="true"/, 'owner-safe mode: media off, preview only')
  assert.match(bubbles[0], /<strong>check<\/strong>/)
  assert.match(bubbles[1], /class="bubble__plain">just plain words</)
  assert.match(bubbles[2], /data-preview-only="true"/, 'a typed path stays inert')
})

test('the override\'s actions are listed in Hermes\'s shortcuts panel, unbound', { skip: !READY && 'dev dependencies not installed' }, async t => {
  const boot = await bootPlugin(t)
  const keybinds = boot.panes.filter(c => c.area === 'keybinds')
  const ids = keybinds.map(c => c.data.id)
  for (const id of ['toggle', 'show-work', 'back', 'open-stock', 'new-bot', 'edit-bot', 'new-job', 'screen']) assert.ok(ids.includes(`grokbot-override.${id}`), id)
  for (const { data } of keybinds) {
    assert.ok(data.label.startsWith('Grokbot Override:'))
    assert.ok(['navigation', 'session', 'view'].includes(data.category), 'one of Hermes\'s panel sections')
    assert.deepEqual(data.defaults, [], 'unbound: never clashes with a built-in chord')
    assert.equal(typeof data.run, 'function')
  }
  const showWork = keybinds.find(c => c.data.id === 'grokbot-override.show-work')
  const before = boot.store.get('showWork') ?? false
  showWork.data.run()
  assert.equal(Boolean(boot.store.get('showWork')), !before, 'runs the same action as the palette')
})
