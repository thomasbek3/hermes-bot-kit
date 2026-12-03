// Review round 1, finding 3: inlining broke deferred scripts. A classic
// `<script defer src>` runs after the document is parsed; inlined in its
// place (in <head>) it ran before <body> existed. Inlined deferred scripts now
// move to the end of <body>, in order; modules stay modules (inline modules
// defer already); `async` keeps its place. Checked by running the page in jsdom.

import assert from 'node:assert/strict'
import test from 'node:test'

import { inlinePreviewAssets } from '../src/core/directives.js'

let JSDOM = null
try {
  ;({ JSDOM } = await import('jsdom'))
} catch {
  /* dev dependencies not installed */
}

function run(html) {
  const errors = []
  const dom = new JSDOM(html, { runScripts: 'dangerously', virtualConsole: undefined })
  dom.window.addEventListener('error', event => errors.push(String(event.message || event.error)))
  return { dom, errors }
}

test('regression: a head `defer` script that touches a body element works after inlining', { skip: !JSDOM && 'jsdom not installed' }, () => {
  const html = '<!doctype html><html><head><script defer src="app.js"></script></head><body><div id="chart"></div></body></html>'
  const out = inlinePreviewAssets(html, { 'script:app.js': 'document.getElementById("chart").textContent = "drawn"' })
  const { dom, errors } = run(out)
  assert.deepEqual(errors, [])
  assert.equal(dom.window.document.getElementById('chart').textContent, 'drawn')
  assert.ok(!out.includes('src="app.js"'), 'inlined, not left as an address')
  dom.window.close()
})

test('deferred scripts keep their order after the body; module and async keep their place', { skip: !JSDOM && 'jsdom not installed' }, () => {
  const html = [
    '<html><head>',
    '<script defer src="a.js"></script>',
    '<script async src="now.js"></script>',
    '<script type="module" defer src="m.mjs"></script>',
    '<script defer src="b.js"></script>',
    '</head><body><p id="x"></p></body></html>'
  ].join('')
  const out = inlinePreviewAssets(html, {
    'script:a.js': 'window.log = (window.log || []).concat("a:" + !!document.getElementById("x"))',
    'script:now.js': 'window.log = (window.log || []).concat("async")',
    'script:m.mjs': 'export {}',
    'script:b.js': 'window.log = (window.log || []).concat("b")'
  })
  assert.ok(out.indexOf('<script>window.log = (window.log || []).concat("async")') < out.indexOf('<body>'), 'async stays in <head>')
  assert.ok(out.indexOf('<script type="module">export {}</script>') < out.indexOf('<body>'), 'the module stays a module in place')
  const a = out.indexOf('concat("a:"')
  const b = out.indexOf('concat("b")')
  assert.ok(out.indexOf('<p id="x"></p>') < a && a < b && b < out.indexOf('</body>'), 'a then b, at the end of <body>')
  const { dom, errors } = run(out)
  assert.deepEqual(errors, [])
  assert.deepEqual([...dom.window.log], ['async', 'a:true', 'b'])
  dom.window.close()
})

test('no </body>: deferred scripts go at the end of the page', () => {
  const out = inlinePreviewAssets('<script defer src="a.js"></script><div id="x"></div>', { 'script:a.js': 'go()' })
  assert.equal(out, '<div id="x"></div><script>go()</script>')
})

test('a deferred script that could not be read keeps its tag in place', () => {
  const html = '<head><script defer src="gone.js"></script><script defer src="a.js"></script></head><body></body>'
  const out = inlinePreviewAssets(html, { 'script:a.js': 'go()' })
  assert.equal(out, '<head><script defer src="gone.js"></script></head><body><script>go()</script></body>')
})
