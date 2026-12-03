// Item 3, loader-faithful: a preview page asking to send text with a hidden
// character gets no Send / Dismiss row; the chat's own error line says why
// and nothing is sent. (Its own file: one plugin boot per test process.)

import assert from 'node:assert/strict'
import test from 'node:test'

import { INTENT_REFUSED_HIDDEN } from '../src/core/directives.js'
import { bootPlugin, READY, waitFor } from './loader-boot.mjs'

const previewMessage = profile => ({
  session_id: profile,
  messages: [
    { id: 11, role: 'user', content: 'show me the chart', timestamp: 1762560000 },
    { id: 12, role: 'assistant', content: 'Here:\n\n::preview{file="charts/week.html"}', timestamp: 1762560005 }
  ],
  pagination: { limit: 120, offset: 0, order: 'latest', returned: 2 }
})

test('loader-faithful: refused widget text shows the error style and never a Send row', { skip: !READY && 'dev dependencies not installed' }, async t => {
  const { panes, workspaces, mount, errors, calls } = await bootPlugin(t, {
    historyFor: previewMessage,
    answers: { 'prompt.submit': () => ({ status: 'streaming' }) },
    api: request => (String(request.path).startsWith('/api/fs/read-text') ? { text: '<p>chart</p>', binary: false, truncated: false } : undefined)
  })
  const rosterEl = mount(panes.find(p => p.id === 'roster').render)
  ;(await waitFor(() => [...rosterEl.querySelectorAll('button.gbo-row')].find(b => b.textContent.includes('Scholar')), 'row')).click()
  const chatEl = mount((await waitFor(() => workspaces.get('grokbot-override'), 'workspace')).render)
  const frame = await waitFor(() => chatEl.querySelector('iframe.gbo-preview-frame'), 'the preview frame')
  const token = JSON.parse(/var t=("[^"]+")/.exec(frame.getAttribute('srcdoc'))[1])
  const acks = []
  frame.contentWindow.addEventListener('message', e => acks.push(e.data))
  window.dispatchEvent(new window.MessageEvent('message', { data: { type: 'hermes-inline-preview-intent', token, id: 1, prompt: 'pay ‮ecilla' }, source: frame.contentWindow }))
  const alert = await waitFor(() => chatEl.querySelector('.gbo-preview-wrap .gbo-card-error[role="alert"]'), 'the error line')
  assert.equal(alert.textContent, INTENT_REFUSED_HIDDEN)
  assert.equal(chatEl.querySelector('.gbo-preview-ask'), null, 'no Send / Dismiss for refused text')
  await waitFor(() => acks.some(a => a?.id === 1 && a.ack?.error === 'refused'), 'the page told')
  assert.equal(calls.filter(c => c.method === 'prompt.submit').length, 0)
  assert.deepEqual(errors, [])
})
