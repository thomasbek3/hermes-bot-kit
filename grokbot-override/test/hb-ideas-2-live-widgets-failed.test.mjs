// Ideas from dantemoon1/hermes-bot (MIT), item 2: a widget Send whose turn
// fails leaves only the `Sent "<text>"` line (no Updating…, no Updated).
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

test('loader-faithful: a failed turn leaves only the Sent line', { skip: !READY && 'dev dependencies not installed' }, async t => {
  const { panes, workspaces, mount, errors, calls, emit } = await bootPlugin(t, {
    historyFor: previewMessage,
    answers: { 'prompt.submit': () => ({ status: 'streaming', user_row_id: 31 }) },
    api: request => (String(request.path).startsWith('/api/fs/read-text') ? { text: '<p>chart</p>', binary: false, truncated: false } : undefined)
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
  await waitFor(() => chatEl.querySelector('.gbo-preview-sent-state')?.textContent === 'Updating…', 'Updating…')
  emit({ type: 'message.start', session_id: 'rt-scholar', payload: {} })
  emit({ type: 'message.complete', session_id: 'rt-scholar', payload: { status: 'error', error: 'boom', text: 'boom', persisted_turn: { row_ids: [31], complete: false, user_row_id: 31 } } })
  await waitFor(() => chatEl.querySelector('.gbo-preview-sent') && !chatEl.querySelector('.gbo-preview-sent-state'), 'only the Sent line')
  assert.equal(chatEl.querySelector('.gbo-preview-sent-words').textContent, 'Sent “refresh”')
  assert.deepEqual(errors, [])
})
