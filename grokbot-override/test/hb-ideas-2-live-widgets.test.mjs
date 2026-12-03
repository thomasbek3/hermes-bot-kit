// Ideas from dantemoon1/hermes-bot (MIT), item 2: live `::preview` widgets.
// After the person Sends a widget's text, a line under the frame says
// `Sent "<text>"`, `Updating…` while the turn that send started runs, and
// `Updated` once the page was re-read in place; a failed turn leaves only the
// Sent line. Scripts and stylesheets the page names beside it are inlined
// (same folder or below, no `..`, no absolute or URL paths, at most 8 files,
// 5 MB together, through the page's own read). Consent, CSP and limits stay.

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  chatTurnSnapshot,
  inlinePreviewAssets,
  PREVIEW_ASSET_MAX_FILES,
  PREVIEW_CSP,
  previewAssetPath,
  previewAssetRefs,
  readPreviewAssets,
  sentLineWords,
  startSentLine,
  stepSentLine
} from '../src/core/directives.js'
import { bootPlugin, READY, waitFor } from './loader-boot.mjs'

test('asset paths: page folder or below, plain parts, right ending; everything else refused', () => {
  assert.equal(previewAssetPath('chart.js', 'script', 'charts/week.html'), 'charts/chart.js')
  assert.equal(previewAssetPath('./lib/chart.umd.min.js', 'script', 'charts/week.html'), 'charts/lib/chart.umd.min.js')
  assert.equal(previewAssetPath('app.mjs', 'script', 'week.html'), 'app.mjs')
  assert.equal(previewAssetPath(' look.css ', 'style', 'a/b/page.html'), 'a/b/look.css')
  for (const bad of ['../up.js', 'lib/../x.js', '/etc/x.js', 'https://cdn.example/x.js', '//cdn.example/x.js', '~/x.js', '.hidden.js', 'a/.b/x.js', 'x.js?v=1', 'x%2e.js', 'a b.js', 'x.ts', 'x.css', 'C:/x.js', 'a\\b.js', '']) {
    assert.equal(previewAssetPath(bad, 'script', 'charts/week.html'), null, bad)
  }
  assert.equal(previewAssetPath('look.js', 'style', 'p.html'), null, 'a stylesheet must end .css')
  assert.equal(previewAssetPath('x'.repeat(298) + '.js', 'script', 'p.html'), null, 'over 300 characters')
})

test('asset refs: scripts the browser runs and stylesheets only, each once, at most 8', () => {
  const html = [
    '<link rel="stylesheet" href="look.css"><link rel="alternate stylesheet" href="alt.css"><link rel=icon href=i.css>',
    '<script src="a.js"></script><script src=./a.js></script><script type="module" src="m.mjs"></script>',
    '<script type="text/plain" src="data.js"></script><script nomodule src="old.js"></script><script src="https://x/y.js"></script>',
    '<script>inline()</script>'
  ].join('')
  assert.deepEqual(previewAssetRefs(html, 'p/page.html'), [
    { kind: 'style', name: 'look.css', path: 'p/look.css' },
    { kind: 'script', name: 'a.js', path: 'p/a.js' },
    { kind: 'script', name: 'm.mjs', path: 'p/m.mjs' }
  ])
  const many = Array.from({ length: 12 }, (_, i) => `<script src="f${i}.js"></script>`).join('')
  assert.equal(previewAssetRefs(many, 'p.html').length, PREVIEW_ASSET_MAX_FILES)
})

test('readPreviewAssets: through the given read, skips failures, stops at the byte budget', async () => {
  const html = '<script src="a.js"></script><script src="b.js"></script><script src="c.js"></script><link rel=stylesheet href=d.css><script src="e.js"></script>'
  const reads = []
  const files = await readPreviewAssets(html, 'w/page.html', async path => {
    reads.push(path)
    if (path === 'w/b.js') throw new Error('gone')
    if (path === 'w/c.js') return { text: 'x', binary: true }
    if (path === 'w/d.css') return { text: 'p{}', truncated: true }
    return { text: path === 'w/e.js' ? 'é'.repeat(6) : 'aaaa', binary: false }
  }, { maxBytes: 10 })
  assert.deepEqual(reads, ['w/a.js', 'w/b.js', 'w/c.js', 'w/d.css', 'w/e.js'])
  assert.deepEqual(files, { 'script:a.js': 'aaaa' }, 'e.js is 12 UTF-8 bytes: over what is left, so reading stops')
})

test('inlinePreviewAssets: the tag replaced by its file; closing tags escaped; unread tags untouched', () => {
  const html = '<head><link rel="stylesheet" media="print" href="./look.css"><script src="a.js"></script><script type="module" src="m.mjs"></script><script src="gone.js"></script></head>'
  const out = inlinePreviewAssets(html, { 'style:look.css': 'b{}</style><script>x()</script>', 'script:a.js': 'var s="</script><img>"; // <!--', 'script:m.mjs': 'export {}' })
  assert.ok(out.includes('<style media="print">b{}<\\/style><script>x()</script></style>'))
  assert.ok(out.includes('<script>var s="<\\/script><img>"; // <\\!--</script>'))
  assert.ok(out.includes('<script type="module">export {}</script>'))
  assert.ok(out.includes('<script src="gone.js"></script>'), 'a file that could not be read keeps its tag (and fails under the CSP)')
  assert.equal(inlinePreviewAssets(html, {}), html)
  assert.ok(!PREVIEW_CSP.includes('unsafe-eval'), 'inline scripts only; never eval')
  assert.ok(PREVIEW_CSP.startsWith("default-src 'none'"), 'still no network')
})

test('the sent line follows the turn the Send started', () => {
  // Idle bot: the next end of work is ours.
  let line = startSentLine('buy  eth\nnow', { busy: false, errors: 0 })
  assert.equal(sentLineWords(line.words), 'buy eth now')
  assert.equal(line.status, 'updating')
  line = stepSentLine(line, { busy: true, errors: 0 })
  assert.equal(line.status, 'updating')
  line = stepSentLine(line, { busy: false, errors: 0 })
  assert.equal(line.status, 'ended', 'ended without a new error: re-read, then Updated')
  // Busy bot: the intent is queued behind the running turn; ours is the next one.
  line = startSentLine('x', { busy: true, errors: 1 })
  line = stepSentLine(line, { busy: false, errors: 1 })
  assert.equal(line.status, 'updating', 'the turn that was running ended; ours has not run yet')
  line = stepSentLine(line, { busy: true, errors: 1 })
  line = stepSentLine(line, { busy: false, errors: 2 })
  assert.equal(line.status, 'failed', 'a new error item: the turn failed')
  assert.equal(stepSentLine(line, { busy: true, errors: 2 }), line, 'settled lines do not move')
  assert.deepEqual(chatTurnSnapshot({ chat: { busy: 1, items: [{ kind: 'error' }, { kind: 'assistant' }, { kind: 'error' }] } }), { busy: true, errors: 2 })
  assert.deepEqual(chatTurnSnapshot(null), { busy: false, errors: 0 })
})

const previewMessage = profile => ({
  session_id: profile,
  messages: [
    { id: 11, role: 'user', content: 'show me the chart', timestamp: 1762560000 },
    { id: 12, role: 'assistant', content: 'Here:\n\n::preview{file="charts/week.html"}', timestamp: 1762560005 }
  ],
  pagination: { limit: 120, offset: 0, order: 'latest', returned: 2 }
})

test('loader-faithful: Send → "Sent" + Updating… → page re-read in place → Updated; siblings inlined', { skip: !READY && 'dev dependencies not installed' }, async t => {
  let version = 1
  const reads = []
  const { panes, workspaces, mount, errors, calls, emit } = await bootPlugin(t, {
    historyFor: previewMessage,
    answers: { 'prompt.submit': () => ({ status: 'streaming' }) },
    api: request => {
      const path = String(request.path)
      if (!path.startsWith('/api/fs/read-text')) return undefined
      reads.push(decodeURIComponent(/path=([^&]+)/.exec(path)[1]))
      if (path.includes('week.html')) {
        return { text: `<html><head><link rel="stylesheet" href="look.css"><script src="lib/draw.js"></script><script src="../secret.js"></script></head><body><p>v${version}</p></body></html>`, binary: false, truncated: false }
      }
      if (path.includes('look.css')) return { text: `p{color:red}/*v${version}*/`, binary: false, truncated: false }
      if (path.includes('draw.js')) return { text: 'window.drawn=1', binary: false, truncated: false }
      return { text: '', binary: true }
    }
  })
  const rosterEl = mount(panes.find(p => p.id === 'roster').render)
  ;(await waitFor(() => [...rosterEl.querySelectorAll('button.gbo-row')].find(b => b.textContent.includes('Scholar')), 'row')).click()
  const chatEl = mount((await waitFor(() => workspaces.get('grokbot-override'), 'workspace')).render)
  const frame = await waitFor(() => chatEl.querySelector('iframe.gbo-preview-frame'), 'the preview frame')
  const srcdoc = frame.getAttribute('srcdoc')
  assert.ok(srcdoc.includes('<style>p{color:red}/*v1*/</style>'), 'the stylesheet beside the page, inlined')
  assert.ok(srcdoc.includes('<script>window.drawn=1</script>'), 'the script beside the page, inlined')
  assert.ok(srcdoc.includes('<script src="../secret.js"></script>'), 'a path out of the folder is never read')
  assert.ok(!reads.includes('secret.js') && !reads.some(r => r.includes('..')))
  assert.deepEqual(reads.slice(0, 3), ['charts/week.html', 'charts/look.css', 'charts/lib/draw.js'])

  const token = JSON.parse(/var t=("[^"]+")/.exec(srcdoc)[1])
  window.dispatchEvent(new window.MessageEvent('message', { data: { type: 'hermes-inline-preview-intent', token, id: 1, prompt: 'show  next\nweek' }, source: frame.contentWindow }))
  await waitFor(() => chatEl.querySelector('.gbo-preview-ask'), 'the pending row: consent kept')
  await new Promise(resolve => setTimeout(resolve, 1050))
  ;[...chatEl.querySelectorAll('.gbo-preview-ask button')].find(b => b.textContent === 'Send').click()
  await waitFor(() => calls.some(c => c.method === 'prompt.submit'), 'the hidden turn')
  const sent = await waitFor(() => chatEl.querySelector('.gbo-preview-sent'), 'the sent line')
  assert.equal(sent.querySelector('.gbo-preview-sent-words').textContent, 'Sent “show next week”')
  assert.equal(sent.querySelector('.gbo-preview-sent-words').getAttribute('title'), 'show  next\nweek')
  await waitFor(() => chatEl.querySelector('.gbo-preview-sent-state')?.textContent === 'Updating…', 'Updating… while the turn runs')
  const readsBefore = reads.length

  // The bot rewrites the page; the turn completes.
  version = 2
  emit({ type: 'message.start', session_id: 'rt-scholar', payload: {} })
  emit({ type: 'message.complete', session_id: 'rt-scholar', payload: { text: 'Updated the chart.' } })
  await waitFor(() => chatEl.querySelector('.gbo-preview-sent-state')?.textContent === 'Updated', 'Updated')
  assert.ok(reads.length > readsBefore, 're-read after the turn')
  const same = chatEl.querySelector('iframe.gbo-preview-frame')
  assert.equal(same, frame, 'the same frame, updated in place')
  assert.ok(same.getAttribute('srcdoc').includes('<p>v2</p>'))
  assert.ok(same.getAttribute('srcdoc').includes('/*v2*/'), 'the files beside it re-read too')
  assert.ok(same.getAttribute('srcdoc').includes('Content-Security-Policy'))
  assert.deepEqual(errors, [])
})
