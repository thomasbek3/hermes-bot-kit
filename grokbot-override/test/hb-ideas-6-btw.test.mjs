// Ideas from dantemoon1/hermes-bot (MIT), item 6: `/btw <question>` asks a
// side question over a snapshot of the chat (`prompt.btw {session_id, text}`
// → `{task_id}`; the answer arrives as `btw.complete {task_id, question,
// text}`), shown as a dismissible dashed card "Not part of the chat" and
// never added to the transcript. Offered in the slash menu only while the
// gateway lists it and has not refused prompt.btw as unknown.

import assert from 'node:assert/strict'
import test from 'node:test'

import { CONTRACT_EVENTS } from '../src/core/contract.js'
import { asideAnswer, DESKTOP_ONLY, parseSlash, slashSurface, withoutBtw } from '../src/core/slash.js'
import { createChatController } from '../src/core/session.js'
import { BOT, gateway } from './harness.mjs'
import { bootPlugin, READY, waitFor } from './loader-boot.mjs'

test('/btw is run in the chat (no longer a window-only command); the event is in the contract', () => {
  assert.equal(slashSurface(parseSlash('/btw what did we decide?')), 'btw')
  assert.ok(!DESKTOP_ONLY.has('btw'))
  assert.ok(CONTRACT_EVENTS.includes('btw.complete'))
  assert.deepEqual(asideAnswer({ text: ' 42 ' }), { error: '', text: '42' })
  assert.deepEqual(asideAnswer({ text: 'error: model refused' }), { error: 'model refused', text: '' })
  assert.deepEqual(withoutBtw([{ text: '/btw' }, { text: '/status' }, '/btw x', { name: 'background' }]), [{ text: '/status' }, { name: 'background' }])
})

test('the answer fills the aside card; nothing reaches the transcript or prompt.submit; Dismiss closes it', async () => {
  const gw = gateway({ 'prompt.btw': () => ({ task_id: 'btw_1' }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  const before = chat.get().chat.items.filter(i => i.kind !== 'aside').length
  assert.deepEqual(await chat.runSlash('/btw what did we decide?'), { ok: true })
  const call = gw.calls.find(c => c.method === 'prompt.btw')
  assert.deepEqual(call.params, { session_id: 'rt-1', text: 'what did we decide?' })
  let aside = chat.get().chat.items.find(i => i.kind === 'aside')
  assert.equal(aside.running, true)
  assert.equal(aside.question, 'what did we decide?')
  assert.equal(chat.get().chat.items.filter(i => i.kind === 'command').length, 0, 'the command card became the aside card')

  gw.emit({ type: 'btw.complete', session_id: 'rt-1', payload: { task_id: 'other', text: 'not ours' } })
  gw.emit({ type: 'btw.complete', session_id: 'rt-1', payload: { task_id: 'btw_1', question: 'what did we decide?', text: 'To ship on Friday.' } })
  aside = chat.get().chat.items.find(i => i.kind === 'aside')
  assert.equal(aside.running, false)
  assert.equal(aside.text, 'To ship on Friday.')
  assert.equal(chat.get().chat.busy, false, 'a side answer is not a turn')
  assert.equal(gw.calls.filter(c => c.method === 'prompt.submit').length, 0)

  // A history refresh keeps the card (it was never stored) and adds no row for it.
  await chat.refresh()
  assert.ok(chat.get().chat.items.some(i => i.kind === 'aside'))
  assert.equal(chat.get().chat.items.filter(i => i.kind !== 'aside').length, before)

  chat.dismissAside(aside.id)
  assert.equal(chat.get().chat.items.some(i => i.kind === 'aside'), false)
  chat.dispose()
})

test('an answer that arrives before the receipt is not lost; a side failure shows as an error', async () => {
  let gw
  gw = gateway({
    'prompt.btw': () => {
      gw.emit({ type: 'btw.complete', session_id: 'rt-1', payload: { task_id: 'btw_fast', text: 'error: provider down' } })
      return { task_id: 'btw_fast' }
    }
  })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  await chat.runSlash('/btw quick?')
  const aside = chat.get().chat.items.find(i => i.kind === 'aside')
  assert.equal(aside.running, false)
  assert.equal(aside.error, 'provider down')
  chat.dispose()
})

test('no answer within the wait: the card says so; usage without a question', async () => {
  const gw = gateway({ 'prompt.btw': () => ({ task_id: 'btw_slow' }) })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  await chat.runSlash('/btw')
  assert.ok(chat.get().chat.items.some(i => i.kind === 'command' && /Usage: \/btw/.test(i.output)))
  assert.equal(gw.calls.filter(c => c.method === 'prompt.btw').length, 0)
  await chat.runSlash('/btw slow?')
  await gw.runTimers()
  const aside = chat.get().chat.items.find(i => i.kind === 'aside')
  assert.equal(aside.error, 'No answer came back.')
  chat.dispose()
})

test('a gateway without prompt.btw: the card says so and /btw leaves the slash menu', async () => {
  const gw = gateway({
    'prompt.btw': () => {
      throw Object.assign(new Error('unknown method: prompt.btw'), { code: -32601 })
    },
    'complete.slash': () => ({ items: [{ text: '/btw', display: '/btw' }, { text: '/status', display: '/status' }], replace_from: 0 })
  })
  const chat = createChatController(BOT, gw.deps)
  await chat.open()
  assert.equal((await chat.completeSlash('/')).items.length, 2, 'listed while not known to be missing')
  await chat.runSlash('/btw hello?')
  assert.match(chat.get().chat.items.find(i => i.kind === 'aside').error, /cannot answer side questions/)
  assert.deepEqual((await chat.completeSlash('/')).items.map(i => i.text), ['/status'])
  chat.dispose()
})

test('loader-faithful: the aside card is dashed, says "Not part of the chat", and dismisses', { skip: !READY && 'dev dependencies not installed' }, async t => {
  const { panes, workspaces, mount, errors, calls, emit } = await bootPlugin(t, {
    answers: { 'prompt.btw': () => ({ task_id: 'btw_ui' }) }
  })
  const rosterEl = mount(panes.find(p => p.id === 'roster').render)
  ;(await waitFor(() => [...rosterEl.querySelectorAll('button.gbo-row')].find(b => b.textContent.includes('Security')), 'row')).click()
  const chatEl = mount((await waitFor(() => workspaces.get('grokbot-override'), 'workspace')).render)
  await waitFor(() => calls.some(c => c.method === 'session.resume'), 'attached')
  // Typed in the composer and sent with Enter, as a person would (once the
  // composer is live; loader-composer.test.mjs does the same).
  const box = await waitFor(() => {
    const el = chatEl.querySelector('textarea')
    return el && !el.disabled ? el : null
  }, 'an enabled composer')
  await new Promise(resolve => setTimeout(resolve, 50))
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
  setter.call(box, '/btw what changed?')
  box.dispatchEvent(new window.Event('input', { bubbles: true }))
  await new Promise(resolve => setTimeout(resolve, 50))
  box.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await waitFor(() => calls.some(c => c.method === 'prompt.btw'), 'prompt.btw sent')
  const card = await waitFor(() => chatEl.querySelector('.gbo-aside'), 'the aside card')
  assert.ok(card.textContent.includes('what changed?'))
  emit({ type: 'btw.complete', session_id: 'rt-security', payload: { task_id: 'btw_ui', question: 'what changed?', text: 'Only the README.' } })
  await waitFor(() => chatEl.querySelector('.gbo-aside-text')?.textContent === 'Only the README.', 'the answer')
  assert.equal(chatEl.querySelector('.gbo-aside-note').textContent, 'Not part of the chat')
  assert.equal(calls.filter(c => c.method === 'prompt.submit').length, 0)
  chatEl.querySelector('.gbo-aside-close').click()
  await waitFor(() => !chatEl.querySelector('.gbo-aside'), 'dismissed')
  assert.deepEqual(errors, [])
})
