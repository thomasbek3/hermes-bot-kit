// Review round 1, finding 2: a sibling asset could escape the page's folder
// through a symlink (the name is checked as written, the read follows the
// link). Hermes's read returns the real path it read (resolved, symlinks
// followed: hermes_cli/web_server_files.py `_resolve_fs_candidate`,
// web_routers/files.py read-text `"path": str(target)`); a file is inlined
// only when that path is inside the page's own real folder. Fail closed:
// no real path, no file (the page itself still shows).

import assert from 'node:assert/strict'
import test from 'node:test'

import { inlinePreviewAssets, insideRealFolder, readPreviewAssets, realFolderOf } from '../src/core/directives.js'

const html = '<link rel="stylesheet" href="look.css"><script src="lib/leak.js"></script><script src="ok.js"></script>'

/** A workspace where `charts/lib` is a symlink to a secrets folder. */
const read = async path =>
  ({
    'charts/look.css': { text: 'p{}', binary: false, path: '/ws/charts/look.css' },
    'charts/lib/leak.js': { text: 'SECRET', binary: false, path: '/home/me/.secrets/leak.js' },
    'charts/ok.js': { text: 'ok()', binary: false, path: '/ws/charts/ok.js' }
  })[path]

test('regression: a file whose real path leaves the page folder (symlink) is not inlined', async () => {
  const files = await readPreviewAssets(html, 'charts/week.html', read, { pagePath: '/ws/charts/week.html' })
  assert.deepEqual(files, { 'style:look.css': 'p{}', 'script:ok.js': 'ok()' })
  const out = inlinePreviewAssets(html, files)
  assert.ok(!out.includes('SECRET'))
  assert.ok(out.includes('<script src="lib/leak.js"></script>'), 'its tag stays and fails under the CSP')
})

test('fail closed: no real path on the page or the file means nothing is inlined', async () => {
  assert.deepEqual(await readPreviewAssets(html, 'charts/week.html', read), {}, 'page read without a path')
  assert.deepEqual(await readPreviewAssets(html, 'charts/week.html', read, { pagePath: 'charts/week.html' }), {}, 'a relative page path is not a real one')
  const noPath = async path => ({ text: 'x', binary: false })
  assert.deepEqual(await readPreviewAssets(html, 'charts/week.html', noPath, { pagePath: '/ws/charts/week.html' }), {}, 'files without a path')
})

test('the page folder itself is a symlink: its real folder is what counts', async () => {
  const files = await readPreviewAssets('<script src="ok.js"></script>', 'charts/week.html', async () => ({ text: 'ok()', binary: false, path: '/data/real/ok.js' }), { pagePath: '/data/real/week.html' })
  assert.deepEqual(files, { 'script:ok.js': 'ok()' })
})

test('real folder checks: prefix tricks, dot segments, Windows paths', () => {
  assert.equal(realFolderOf('/ws/charts/week.html'), '/ws/charts/')
  assert.equal(realFolderOf('C:\\ws\\week.html'), 'C:\\ws\\')
  assert.equal(realFolderOf(''), '')
  assert.equal(realFolderOf('/ws/../week.html'), '')
  assert.equal(insideRealFolder('/ws/charts/lib/a.js', '/ws/charts/'), true)
  assert.equal(insideRealFolder('/ws/charts-evil/a.js', '/ws/charts/'), false)
  assert.equal(insideRealFolder('/ws/charts/../x.js', '/ws/charts/'), false)
  assert.equal(insideRealFolder('/ws/charts/', '/ws/charts/'), false)
  assert.equal(insideRealFolder(undefined, '/ws/charts/'), false)
  assert.equal(insideRealFolder('C:\\ws\\lib\\a.js', 'C:\\ws\\'), true)
})
