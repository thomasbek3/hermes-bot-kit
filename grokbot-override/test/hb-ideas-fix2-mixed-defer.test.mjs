// Review round 2, finding 5: a page with both a `type="module"` script and a
// classic `defer` script among the sibling files. In a browser both run after
// parsing, in page order; inlined, the classic one moved to the end of <body>
// while the module kept its place, so the module ran first. Such a page now
// inlines nothing (it shows as before sibling files were read). Pages with
// only deferred classic scripts, or only modules, are inlined as before.

import assert from 'node:assert/strict'
import test from 'node:test'

import { inlinePreviewAssets, mixesModuleAndDefer, readPreviewAssets } from '../src/core/directives.js'

const MIXED = [
  '<html><head>',
  '<script defer src="setup.js"></script>',
  '<script type="module" src="app.mjs"></script>',
  '<link rel="stylesheet" href="look.css">',
  '</head><body><div id="x"></div></body></html>'
].join('')

const reader = calls => async path => {
  calls.push(path)
  return { text: `/* ${path} */`, path: `/w/site/${path.split('/').pop()}` }
}

test('regression: module + classic defer: nothing is inlined, the page is unchanged', () => {
  const files = { 'script:setup.js': 'window.ready = true', 'script:app.mjs': 'if (!window.ready) throw new Error("order")', 'style:look.css': 'p{}' }
  assert.equal(inlinePreviewAssets(MIXED, files), MIXED)
})

test('regression: module + classic defer: no sibling file is even read', async () => {
  const calls = []
  const files = await readPreviewAssets(MIXED, 'site/index.html', reader(calls), { pagePath: '/w/site/index.html' })
  assert.deepEqual(files, {})
  assert.deepEqual(calls, [])
})

test('only deferred classic scripts (and a stylesheet): inlined as before', async () => {
  const html = '<head><script defer src="a.js"></script><link rel="stylesheet" href="s.css"></head><body><p></p></body>'
  const calls = []
  const files = await readPreviewAssets(html, 'site/index.html', reader(calls), { pagePath: '/w/site/index.html' })
  assert.deepEqual(Object.keys(files).sort(), ['script:a.js', 'style:s.css'])
  assert.equal(inlinePreviewAssets(html, files), '<head><style>/* site/s.css */</style></head><body><p></p><script>/* site/a.js */</script></body>')
})

test('only modules: inlined as before, in place', async () => {
  const html = '<head><script type="module" src="a.mjs"></script><script type="module" defer src="b.mjs"></script></head><body></body>'
  const calls = []
  const files = await readPreviewAssets(html, 'site/index.html', reader(calls), { pagePath: '/w/site/index.html' })
  assert.deepEqual(Object.keys(files).sort(), ['script:a.mjs', 'script:b.mjs'])
  assert.equal(
    inlinePreviewAssets(html, files),
    '<head><script type="module">/* site/a.mjs */</script><script type="module">/* site/b.mjs */</script></head><body></body>'
  )
})

test('an async classic script beside a module is not a deferred one', () => {
  const html = '<script async defer src="a.js"></script><script type="module" src="m.mjs"></script>'
  const out = inlinePreviewAssets(html, { 'script:a.js': 'a()', 'script:m.mjs': 'm()' })
  assert.equal(out, '<script>a()</script><script type="module">m()</script>')
  assert.equal(mixesModuleAndDefer([{ kind: 'script', module: true }, { kind: 'style', deferred: false }]), false)
})
