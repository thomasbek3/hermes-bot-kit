// Review round 2, finding 3 (the widget side): when the receipt names no turn
// (a legacy `queued` receipt: a turn started between our idle check and the
// submit), the line never claims `Updated`. It says `Sent "<text>"` and the
// page is read again after every turn end on the chat, for 10 minutes.
// (Its own file: one plugin boot per test process.)

import assert from 'node:assert/strict'
import test from 'node:test'

import { bootPlugin, READY, waitFor } from './loader-boot.mjs'

const previewMessage = profile => ({
  session_id: profile,
  messages: [
    { id: 11, role: 'user', content: 'show me the chart', timestamp: 1762560000 },
    { id: 12, role: 'assistant', content: 'Here:\n\n::preview{file="charts/week.html"}', timestamp: 1762560005 }
  ],
  pagination: { limit: 120, offset: 0, order: 'latest', returned: 2 }
})

test('loader-faithful: a receipt that names no turn: Sent only, the page re-read after every turn end, never Updated', { skip: !READY && 'dev dependencies not installed' }, async t => {
  let version = 1
  let pageReads = 0
  const { panes, workspaces, mount, errors, calls, emit } = await bootPlugin(t, {
    historyFor: previewMessage,
    answers: { 'prompt.submit': () => ({ status: 'queued' }) },
    api: request => {
      if (!String(request.path).startsWith('/api/fs/read-text')) return undefined
      pageReads += 1
      return { text: `<p>v${version}</p>`, binary: false, truncated: false }
    }
  })
  const rosterEl = mount(panes.find(p => p.id === 'roster').render)
  ;(await waitFor(() => [...rosterEl.querySelectorAll('button.gbo-row')].find(b => b.textContent.includes('Scholar')), 'row')).click()
  const chatEl = mount((await waitFor(() => workspaces.get('grokbot-override'), 'workspace')).render)
  const frame = await waitFor(() => chatEl.querySelector('iframe.gbo-preview-frame'), 'the preview frame')
  const token = JSON.parse(/var t=("[^"]+")/.exec(frame.getAttribute('srcdoc'))[1])
  window.dispatchEvent(new window.MessageEvent('message', { data: { type: 'hermes-inline-preview-intent', token, id: 1, prompt: 'refresh' }, source: frame.contentWindow }))
  await waitFor(() => chatEl.querySelector('.gbo-preview-ask'), 'the pending row')
  await new Promise(resolve => setTimeout(resolve, 1050))
  ;[...chatEl.querySelectorAll('.gbo-preview-ask button')].find(b => b.textContent === 'Send').click()
  await waitFor(() => calls.some(c => c.method === 'prompt.submit'), 'the hidden turn')
  await waitFor(() => chatEl.querySelector('.gbo-preview-sent') && !chatEl.querySelector('.gbo-preview-sent-state'), 'only the Sent line')
  assert.equal(chatEl.querySelector('.gbo-preview-sent-words').textContent, 'Sent “refresh”')

  // The turn ahead of it ends, then (perhaps) ours: each end re-reads the page.
  const before = pageReads
  version = 2
  emit({ type: 'message.start', session_id: 'rt-scholar', payload: {} })
  emit({ type: 'message.complete', session_id: 'rt-scholar', payload: { text: 'other turn' } })
  await waitFor(() => chatEl.querySelector('iframe.gbo-preview-frame').getAttribute('srcdoc').includes('<p>v2</p>'), 're-read after the first end')
  version = 3
  emit({ type: 'message.start', session_id: 'rt-scholar', payload: {} })
  emit({ type: 'message.complete', session_id: 'rt-scholar', payload: { text: 'refreshed' } })
  await waitFor(() => chatEl.querySelector('iframe.gbo-preview-frame').getAttribute('srcdoc').includes('<p>v3</p>'), 're-read after the second end')
  assert.ok(pageReads >= before + 2)
  assert.equal(chatEl.querySelector('iframe.gbo-preview-frame'), frame, 'updated in place')
  assert.equal(chatEl.querySelector('.gbo-preview-sent-state'), null, 'never Updating… or Updated')
  assert.equal(chatEl.querySelector('.gbo-preview-sent-words').textContent, 'Sent “refresh”')
  assert.deepEqual(errors, [])
})
