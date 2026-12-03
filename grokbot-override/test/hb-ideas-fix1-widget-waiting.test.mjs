// Review round 1, findings 1 and 4, through the loader: a widget Send to a
// busy bot is held (never submitted into a running turn, where Hermes's busy
// queue could merge it into a visible prompt): the line under the frame reads
// `Waiting for <bot> to finish…` with Dismiss. Once the turn ends it is sent;
// `Updated` follows the turn THAT submit started, not the turn that was
// running when the user clicked. (Its own file: one plugin boot per process.)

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

const intentSubmits = calls => calls.filter(c => c.method === 'prompt.submit' && c.params?.display_kind === 'hidden')

async function clickSend(chatEl, frame, id, prompt) {
  const token = JSON.parse(/var t=("[^"]+")/.exec(frame.getAttribute('srcdoc'))[1])
  window.dispatchEvent(new window.MessageEvent('message', { data: { type: 'hermes-inline-preview-intent', token, id, prompt }, source: frame.contentWindow }))
  await waitFor(() => chatEl.querySelector('.gbo-preview-ask'), 'the pending row')
  await new Promise(resolve => setTimeout(resolve, 1050))
  ;[...chatEl.querySelectorAll('.gbo-preview-ask button')].find(b => b.textContent === 'Send').click()
}

test('loader-faithful: busy bot → Waiting… (Dismiss drops it) → sent after the turn → Updated after ITS turn', { skip: !READY && 'dev dependencies not installed' }, async t => {
  let version = 1
  let running = true
  const { panes, workspaces, mount, errors, calls, emit } = await bootPlugin(t, {
    historyFor: previewMessage,
    answers: {
      'session.resume': params => ({ session_id: 'rt-scholar', running, message_count: 2 }),
      'session.active_list': params => ({ sessions: [{ id: params.current_session_id, status: running ? 'working' : 'idle' }] }),
      'prompt.submit': () => ((running = true), { status: 'streaming', user_row_id: 52 })
    },
    api: request => (String(request.path).startsWith('/api/fs/read-text') ? { text: `<p>v${version}</p>`, binary: false, truncated: false } : undefined)
  })
  const rosterEl = mount(panes.find(p => p.id === 'roster').render)
  ;(await waitFor(() => [...rosterEl.querySelectorAll('button.gbo-row')].find(b => b.textContent.includes('Scholar')), 'row')).click()
  const chatEl = mount((await waitFor(() => workspaces.get('grokbot-override'), 'workspace')).render)
  const frame = await waitFor(() => chatEl.querySelector('iframe.gbo-preview-frame'), 'the preview frame')

  // 1. Held, then dismissed: nothing is sent.
  await clickSend(chatEl, frame, 1, 'refresh')
  const state = await waitFor(() => chatEl.querySelector('.gbo-preview-sent-state.is-waiting'), 'the waiting line')
  assert.match(state.textContent, /^Waiting for .+ to finish…$/)
  ;[...chatEl.querySelectorAll('.gbo-preview-sent button')].find(b => b.textContent === 'Dismiss').click()
  await waitFor(() => !chatEl.querySelector('.gbo-preview-sent'), 'the line is gone')
  assert.equal(intentSubmits(calls).length, 0, 'a dismissed intent is never sent')
  assert.equal(chatEl.querySelector('.gbo-card-error'), null, 'Dismiss is not an error')

  // 2. Held, then sent when the running turn ends.
  await clickSend(chatEl, frame, 2, 'next week')
  await waitFor(() => chatEl.querySelector('.gbo-preview-sent-state.is-waiting'), 'waiting again')
  await new Promise(resolve => setTimeout(resolve, 50))
  assert.equal(intentSubmits(calls).length, 0, 'never submitted into the running turn')
  version = 2 // the RUNNING turn rewrites the page; it is not ours
  running = false
  emit({ type: 'message.complete', session_id: 'rt-scholar', payload: { text: 'report done', persisted_turn: { row_ids: [50, 51], complete: true, user_row_id: 50 } } })
  await waitFor(() => intentSubmits(calls).length === 1, 'sent once the bot is idle')
  await waitFor(() => chatEl.querySelector('.gbo-preview-sent-state')?.textContent === 'Updating…', 'Updating… while OUR turn runs')
  await new Promise(resolve => setTimeout(resolve, 50))
  assert.equal(chatEl.querySelector('.gbo-preview-sent-state')?.textContent, 'Updating…', 'the earlier turn’s end is not ours')
  version = 3
  emit({ type: 'message.start', session_id: 'rt-scholar', payload: {} })
  running = false
  emit({ type: 'message.complete', session_id: 'rt-scholar', payload: { text: 'Next week shown.', persisted_turn: { row_ids: [52, 53], complete: true, user_row_id: 52 } } })
  await waitFor(() => chatEl.querySelector('.gbo-preview-sent-state')?.textContent === 'Updated', 'Updated')
  assert.ok(chatEl.querySelector('iframe.gbo-preview-frame').getAttribute('srcdoc').includes('<p>v3</p>'))
  assert.equal(chatEl.querySelector('.gbo-preview-sent-words').textContent, 'Sent “next week”')
  assert.deepEqual(errors, [])
})
