// Review round 2, finding 4: a held widget intent showed Dismiss even after
// its dispatch had started (the bot went idle and the submit was on its way),
// so a click looked like it cancelled something already sent. The widget is
// now told when dispatch begins; from then on the line says `Sending…` with
// no Dismiss, then `Updating…` / `Updated` as before.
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

test('loader-faithful: Waiting… (Dismiss) → dispatch begins → Sending… with no Dismiss → Updating… → Updated', { skip: !READY && 'dev dependencies not installed' }, async t => {
  let running = true
  let release = null
  const submitGate = new Promise(resolve => (release = resolve))
  const { panes, workspaces, mount, errors, calls, emit } = await bootPlugin(t, {
    historyFor: previewMessage,
    answers: {
      'session.resume': () => ({ session_id: 'rt-scholar', running, message_count: 2 }),
      'session.active_list': params => ({ sessions: [{ id: params.current_session_id, status: running ? 'working' : 'idle' }] }),
      // The submit is slow to answer: the line must not offer Dismiss meanwhile.
      'prompt.submit': async () => (await submitGate, (running = true), { status: 'streaming', user_row_id: 61 })
    },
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

  const dismiss = () => [...chatEl.querySelectorAll('.gbo-preview-sent button')].find(b => b.textContent === 'Dismiss')
  await waitFor(() => chatEl.querySelector('.gbo-preview-sent-state.is-waiting'), 'held: the waiting line')
  assert.ok(dismiss(), 'Dismiss while held')

  // The turn ends and the gateway says idle: the dispatch begins.
  running = false
  emit({ type: 'message.complete', session_id: 'rt-scholar', payload: { text: 'report done' } })
  await waitFor(() => calls.some(c => c.method === 'prompt.submit'), 'the submit is on its way')
  await waitFor(() => chatEl.querySelector('.gbo-preview-sent-state')?.textContent === 'Sending…', 'Sending…')
  assert.equal(dismiss(), undefined, 'no Dismiss once dispatch began')
  assert.equal(chatEl.querySelector('.gbo-preview-sent-words').textContent, '“refresh”', 'not called Sent yet')

  release()
  await waitFor(() => chatEl.querySelector('.gbo-preview-sent-state')?.textContent === 'Updating…', 'Updating…')
  assert.equal(chatEl.querySelector('.gbo-preview-sent-words').textContent, 'Sent “refresh”')
  assert.equal(dismiss(), undefined)
  running = false
  emit({ type: 'message.start', session_id: 'rt-scholar', payload: {} })
  emit({ type: 'message.complete', session_id: 'rt-scholar', payload: { text: 'Refreshed.', persisted_turn: { row_ids: [61, 62], complete: true, user_row_id: 61 } } })
  await waitFor(() => chatEl.querySelector('.gbo-preview-sent-state')?.textContent === 'Updated', 'Updated')
  assert.deepEqual(errors, [])
})
