// The chat tab: floating header (bot pill, Share), transcript (time dividers,
// grouped bubbles with hover times, tool activity, thinking, approval cards),
// composer, and the profile panel. Markup uses the reference layout's class
// names (chat__header, transcript, group, bubble, card, activity-line,
// details; see styles-ref.ts); the gbo-* classes are hooks.

import * as React from 'react'

import { accessLevelLabel, approvalNamesNothing, approvalTitle, choiceLabel } from '../core/approvals.js'
import { botTintVars } from '../core/colors.js'
import { draftOwnerKey } from '../core/drafts.js'
import { drawerKeyDown, trapFocus } from '../core/focus.js'
import { displayName, rowKey } from '../core/roster.js'
import { cornerClass, groupMessages } from '../core/groups.js'
import { clock, withDividers } from '../core/time.js'
import { withNewMarker } from '../core/newMarker.js'
import { activityLabel, withoutSilence } from '../core/workRows.js'
import { withTurnWork } from '../core/turnWork.js'
import { withWorkTimes } from '../core/workTime.js'
import { streamSafeParts } from '../core/streamSafe.js'
import { previewStartHeight } from '../core/directives.js'
import { withEmailDrafts } from '../core/emailDrafts.js'
import { FAILED_TITLE, STILL_FAILING_TITLE, withTurnCards } from '../core/turnError.js'
import { app, canToggleSidebar, type ChatSlot, findBot, freshBot, mainSlot, metaFor, noteTranscript, openBotInNewTab, openInBotMode, resetPanelWidth, selectBot, setPanelOpen, startPanelResize, stockHandoffProblem, toggleSidebar } from './app'
import { roster2 } from './rosterStores'
import { newChatWith } from './rosterActions'
import { BotAvatar, botColor } from './Avatar'
import { Composer } from './Composer'
import { IconChevron, IconChevronDown, IconOpen, IconPanel, IconSidebar, IconX } from './icons'
import { MenuButton } from './kit'
import { DirectiveBlock, DirectiveContext, type DirectiveScope, type IntentHooks, useDirectiveSegments } from './Directives'
import { EmailDraftCard } from './EmailDraft'
import { BotProse } from './Media'
import { ANCHOR_ATTR, STICK_PX, useStickToBottom } from './stickToBottom'
import { AssistantActions, Reactions, UserActions } from './MessageActions'
import { ProfilePanel } from './Profile'
import { OverlayScroll } from './OverlayScroll'
import { SettledChoiceCard, WaitingCard } from './Prompts'
import { ToolGroup } from './Tools'
import { HelperCard, TurnFiles, WorkFoldRow } from './Work'
import { useStore } from './store'
import { Markdown } from './sdk'
import { keepLineBreaks, looksLikeMarkdown } from '../core/userMarkdown.js'

function Thinking({ text }: { text: string }) {
  return (
    <details className="gbo-think">
      <summary>
        <IconChevron />
        Thought
      </summary>
      <div className="gbo-think-body">{text}</div>
    </details>
  )
}

export function ApprovalCard({ item, onAnswer }: { item: any; onAnswer: (requestId: string, choice: string) => void }) {
  const pending = item.status === 'pending'
  const answering = item.status === 'answering'
  const stateText =
    item.status === 'answered'
      ? choiceLabel(item, item.answer)
      : item.status === 'resolved'
        ? 'Answered in another window'
        : item.status === 'expired'
          ? 'No longer waiting, nothing was approved'
          : item.status === 'cancelled'
          ? 'No longer waiting'
          : answering
            ? 'Sending…'
            : ''
  const ok = item.status === 'answered' && item.answer !== 'deny'
  const sandbox = item.approvalKind === 'access' || item.approvalKind === 'network'
  const namesNothing = approvalNamesNothing(item)
  return (
    <div className={`card${pending ? '' : ' is-resolved'}`} role="group" aria-label="Approval needed" data-approval-kind={item.approvalKind || 'command'}>
      <div className="card__head">
        <div className="card__titles">
          <div className="card__title">{approvalTitle(item)}</div>
          {item.description && !sandbox ? <div className="card__sub">{item.description}</div> : null}
        </div>
      </div>
      {item.approvalKind === 'access' && item.target ? (
        <div className="card__body gbo-approval-target">
          <code>{item.target.path}</code>
          {item.target.access ? <div className="card__sub">{accessLevelLabel(item.target.access)}</div> : null}
        </div>
      ) : item.approvalKind === 'network' && item.target ? (
        <div className="card__body gbo-approval-target">
          <code>{item.target.label || item.target.host}</code>
          {item.target.label ? <div className="card__sub">{item.target.host}</div> : null}
        </div>
      ) : namesNothing ? (
        <div className="card__body gbo-approval-target">
          <div className="card__sub">The request names no {item.approvalKind === 'access' ? 'folder' : 'site'}, so it can only be denied.</div>
        </div>
      ) : sandbox && item.description ? (
        <div className="card__sub">{item.description}</div>
      ) : null}
      {sandbox && item.risk ? <div className="card__sub gbo-approval-risk">{item.risk}</div> : null}
      {item.command && !sandbox ? (
        <div className="card__body">
          <code>{item.command}</code>
        </div>
      ) : null}
      {sandbox && pending && item.choices.includes('once') ? <div className="card__sub gbo-approval-hint">Allow lasts until the sandbox is switched off.</div> : null}
      {pending ? (
        <div className="card__actions">
          {item.choices.map((choice: string) => (
            <button
              key={choice}
              type="button"
              className={`btn btn--sm ${choice === 'once' || (namesNothing && choice === 'deny') ? 'btn--primary' : 'btn--secondary'}`}
              disabled={!item.requestId}
              onClick={() => onAnswer(item.requestId, choice)}
            >
              {choiceLabel(item, choice)}
            </button>
          ))}
        </div>
      ) : (
        <div className={`card__outcome${ok ? ' is-ok' : ''}`}>
          {ok ? '✓ ' : ''}
          {stateText}
        </div>
      )}
      {item.error ? <div className="card__error gbo-card-error">{item.error}</div> : null}
    </div>
  )
}

/** Status line under a user bubble: sending, receipt, or a failed send with
 *  its way forward. A definite refusal offers Retry; a "delivery unknown"
 *  send never does (it may already be stored or queued): only a read-only
 *  check and Hermes Bot Mode (review r2 #7, r3 #1-#2). */
export function UserMeta({
  item,
  onRetry,
  onRecheck,
  onOpen
}: {
  item: any
  onRetry: (clientId: string) => void
  onRecheck: (clientId: string) => void
  onOpen: () => void
}) {
  if (item.failed) {
    if (item.delivery !== 'not-sent') {
      const status = !item.checked
        ? 'Delivery unknown: checking the chat history…'
        : item.checkFailed
          ? 'Delivery unknown: the chat history could not be read.'
          : 'Delivery unknown: not in the chat history yet. It may still be queued.'
      if (item.idempotent) {
        // It carried its submission id: a retry re-sends the same message
        // under the same id, and Hermes answers with the original instead of
        // running it twice (stock's explicit retry, PARITY C6).
        return (
          <div className="gbo-msg-meta gbo-msg-failed">
            <span>{status} Retrying is safe: Hermes recognises this message and never runs it twice.</span>
            <button type="button" className="gbo-pill-btn" onClick={() => onRetry(item.id)}>
              Retry
            </button>
            {item.checked ? (
              <button type="button" className="gbo-pill-btn" onClick={() => onRecheck(item.id)}>
                Check again
              </button>
            ) : null}
          </div>
        )
      }
      return (
        <div className="gbo-msg-meta gbo-msg-failed">
          <span>
            {status} It is not sent again from here, so it cannot run twice.
          </span>
          {item.checked ? (
            <button type="button" className="gbo-pill-btn" onClick={() => onRecheck(item.id)}>
              Check again
            </button>
          ) : null}
          <button type="button" className="gbo-pill-btn" onClick={onOpen}>
            Open in Hermes Bot Mode
          </button>
        </div>
      )
    }
    return (
      <div className="gbo-msg-meta gbo-msg-failed">
        Not sent: {item.failed}
        <button type="button" className="gbo-pill-btn" onClick={() => onRetry(item.id)}>
          Retry
        </button>
      </div>
    )
  }
  if (item.receipt === 'unknown') {
    return <div className="gbo-msg-meta gbo-msg-failed">Hermes accepted this message but lost track of it, so it will not run.</div>
  }
  if (item.receipt === 'terminal') return <div className="gbo-msg-meta">Already delivered</div>
  if (item.pending || item.receipt === 'queued' || item.receipt === 'steered' || item.receipt === 'redirected') {
    return (
      <div className="gbo-msg-meta">
        {item.pending ? 'Sending…' : item.receipt === 'queued' ? 'Queued after the current reply' : 'Sent to the running reply'}
      </div>
    )
  }
  return null
}

/** How often a streaming reply re-renders at most (core/streamSafe.js). */
export const STREAM_RENDER_MS = 60

/** The streamed text, re-rendered at most every STREAM_RENDER_MS while it
 *  streams (a long reply never locks the UI); the full text at once when done.
 *  One interval per stream, cleared on cleanup, so an effect replay (React
 *  StrictMode) or an unmount never leaves it stuck or running. */
export function useStreamText(text: string, streaming: boolean): string {
  const [shown, setShown] = React.useState(text)
  const latest = React.useRef(text)
  latest.current = text
  React.useEffect(() => {
    if (!streaming) return undefined
    setShown(latest.current)
    const id = setInterval(() => setShown(current => (current === latest.current ? current : latest.current)), STREAM_RENDER_MS)
    return () => clearInterval(id)
  }, [streaming])
  return streaming ? shown : text
}

/** Where a directive still streaming will be, never the raw `::card{…`
 *  text: a card gets the card's own loading shell (with a skeleton line); a
 *  preview the preview's loading shell at the height it asked for, the
 *  height its frame starts at (Directives.tsx PreviewDirective). */
function DirectivePlaceholder({ pending }: { pending: { name: string; attrs: any } }) {
  return (
    <div className="gbo-directive is-pending" aria-hidden="true">
      {pending.name === 'preview' ? (
        <div className="gbo-preview is-loading is-pending" style={{ height: previewStartHeight(pending.attrs?.height) }} />
      ) : (
        <div className="gbo-dcard is-loading is-pending">
          <span className="gbo-dcard-skeleton" />
        </div>
      )}
    </div>
  )
}

/** An assistant message: one bubble, or, in the open chat, bubbles with its
 *  live `::card` / `::preview` directives between them (Directives.tsx).
 *  A streaming reply renders through the same prose path as a finished one
 *  (live formatting), on its render-stable prefix (core/streamSafe.js), so
 *  the switch to done changes nothing but the caret and the hover actions.
 *  One rendering path from the first tick: prose and directives are keyed
 *  by their own running count (p0, d0, p1 …), so a directive completing
 *  never remounts the prose before it (an expanded code block stays open).
 *  The rendered segments are memoised: between throttled ticks a new delta
 *  re-renders this component only, never the markdown under it. */
export function AssistantBody({ item, bot, pos }: { item: any; bot: any; pos: string }) {
  const streaming = Boolean(item.streaming)
  const shown = useStreamText(item.text, streaming)
  const safe = React.useMemo(() => (streaming ? streamSafeParts(shown) : null), [streaming, shown])
  const text = safe ? safe.text : item.text
  const { segments: found, scope } = useDirectiveSegments(text)
  const segments = React.useMemo(() => (found && scope ? found : [{ kind: 'prose', text }]), [found, scope, text])
  const time = React.useMemo(() => (item.at ? <span className="bubble__time">{clock(item.at)}</span> : null), [item.at])
  const poll = Boolean(scope?.recent.has(item.id))
  // The same elements while nothing they show changed: React skips their
  // subtree, so a delta between throttled ticks never re-runs the markdown.
  const body = React.useMemo(() => {
    const lastProse = segments.map((segment: any) => segment.kind).lastIndexOf('prose')
    let prose = 0
    let directives = 0
    return segments.map((segment: any, index: number) =>
      segment.kind === 'prose' ? (
        <BotProse
          key={`p${prose++}`}
          bot={bot}
          text={segment.text}
          pos={pos}
          time={index === lastProse ? time : null}
          streaming={streaming && index === lastProse}
        />
      ) : (
        <DirectiveBlock key={`d${directives++}`} segment={segment} poll={poll} scope={scope!} />
      )
    )
  }, [segments, bot, pos, time, streaming, poll, scope])
  const placeholder = React.useMemo(() => (safe?.pending && scope ? <DirectivePlaceholder pending={safe.pending} /> : null), [safe, scope])
  return (
    <>
      {body}
      {placeholder}
    </>
  )
}

/** A failed turn: one calm line, the raw error behind Details, and Try
 *  again (the supported /retry, controller.retryTurn). A retry that fails
 *  too offers a new chat with this bot instead (core/turnError.js). */
/** A /btw side answer (idea from dantemoon1/hermes-bot, MIT): a dashed card
 *  that is never part of the chat (core/session.js askAside). Dismissing it
 *  only closes the card. */
export function AsideCard({ item, controller }: { item: any; controller?: any }) {
  return (
    <div className="gbo-aside" role="group" aria-label="Side answer, not part of the chat">
      <div className="gbo-aside-head">
        <span className="gbo-aside-title">/btw</span>
        <span className="gbo-aside-sub">Side answer</span>
        <button type="button" className="icon-btn gbo-aside-close" aria-label="Dismiss side answer" title="Dismiss" onClick={() => controller?.dismissAside?.(item.id)}>
          <IconX />
        </button>
      </div>
      {item.question ? <div className="gbo-aside-question">{item.question}</div> : null}
      <div className="gbo-aside-rule" aria-hidden="true" />
      {item.running ? (
        <div className="gbo-shimmer gbo-aside-wait">Thinking…</div>
      ) : item.error ? (
        <div className="gbo-card-error" role="alert">
          {item.error}
        </div>
      ) : (
        <div className="gbo-aside-text">{item.text || 'No answer.'}</div>
      )}
      <div className="gbo-aside-note">Not part of the chat</div>
    </div>
  )
}

export function TurnErrorCard({ item, bot, controller }: { item: any; bot: any; controller?: any }) {
  const [open, setOpen] = React.useState(false)
  const [starting, setStarting] = React.useState(false)
  // A double click is one retry: the controller refuses a second one while
  // the first runs, and the button is off from the first click on.
  const pressed = React.useRef(false)
  React.useEffect(() => {
    if (!item.retrying) pressed.current = false
  }, [item.retrying, item.id])
  const retry = () => {
    if (pressed.current || item.retrying || !item.canRetry || !controller?.retryTurn) return
    pressed.current = true
    setStarting(true)
    void Promise.resolve(controller.retryTurn(item.id, item.prompt)).finally(() => setStarting(false))
  }
  const busy = item.retrying || starting
  return (
    <div className="gbo-turn-error" role="group" aria-label="Reply failed">
      <div className="gbo-turn-error-title">{item.stillFailing ? `${STILL_FAILING_TITLE}.` : FAILED_TITLE}</div>
      <div className="gbo-turn-error-actions">
        {item.stillFailing ? (
          <button type="button" className="gbo-pill-btn is-primary" onClick={() => newChatWith(bot)}>
            Start a new chat
          </button>
        ) : (
          <button type="button" className="gbo-pill-btn is-primary" disabled={busy || !item.canRetry} aria-busy={busy || undefined} onClick={retry}>
            {busy ? 'Trying again…' : 'Try again'}
          </button>
        )}
        {item.detail ? (
          <button type="button" className="gbo-link-btn gbo-turn-error-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
            Details
          </button>
        ) : null}
      </div>
      {item.detail ? (
        <div className="gbo-turn-error-detail" hidden={!open}>
          {item.detail}
        </div>
      ) : null}
    </div>
  )
}

function Item({
  item,
  bot,
  onAnswer,
  onRetry,
  onRecheck,
  onOpen,
  controller,
  busy = false,
  onPrefill = () => undefined,
  pos = ''
}: {
  item: any
  bot: any
  onAnswer: (requestId: string, choice: string) => void
  onRetry: (clientId: string) => void
  onRecheck: (clientId: string) => void
  onOpen: () => void
  controller?: any
  busy?: boolean
  onPrefill?: (text: string) => void
  /** The bubble's tail-corner class in its group (core/groups.js). */
  pos?: string
}) {
  const react = (emoji: string) => void controller?.react(item.id, emoji)
  switch (item.kind) {
    case 'divider':
      return <div className="divider gbo-divider">{item.label}</div>
    case 'new':
      return <NewLine />
    case 'user':
      return (
        <div className="gbo-msg is-user" {...{ [ANCHOR_ATTR]: String(item.renderKey ?? item.id) }}>
          {item.attachments?.length ? (
            <div className="gbo-attach-chips">
              {item.attachments.map((a: any, i: number) => (
                <span key={i} className="gbo-chip">
                  {a.name || a.kind}
                </span>
              ))}
            </div>
          ) : null}
          {item.text ? (
            <div className="bubble-wrap is-right">
              <div className={`bubble is-user${pos}`}>
                <UserText text={item.text} />
              </div>
              {item.at ? <span className="bubble__time">{clock(item.at)}</span> : null}
            </div>
          ) : null}
          <Reactions item={item} onReact={react} />
          <UserMeta item={item} onRetry={onRetry} onRecheck={onRecheck} onOpen={onOpen} />
          <UserActions item={item} controller={controller} busy={busy} onPrefill={onPrefill} />
        </div>
      )
    case 'assistant':
      return (
        <div className="gbo-msg is-bot" {...{ [ANCHOR_ATTR]: String(item.renderKey ?? item.id) }}>
          {item.reasoning ? <Thinking text={item.reasoning} /> : null}
          {item.text ? <AssistantBody item={item} bot={bot} pos={pos} /> : null}
          <Reactions item={item} onReact={react} />
          {item.text && !item.streaming ? <AssistantActions item={item} controller={controller} busy={busy} /> : null}
        </div>
      )
    case 'tools':
      return <ToolGroup item={item} bot={bot} />
    case 'work-fold':
      return <WorkFoldRow item={item} />
    case 'helper':
      return <HelperCard item={item} bot={bot} controller={controller} />
    case 'turn-files':
      return <TurnFiles item={item} bot={bot} />
    case 'approval':
      return <ApprovalCard item={item} onAnswer={onAnswer} />
    case 'email-draft':
      return <EmailDraftCard item={item} bot={bot} controller={controller} />
    case 'clarify':
      return <SettledChoiceCard item={item} />
    case 'notice':
      return (
        <div className="system-event gbo-notice" title={item.title || undefined}>
          {item.text}
        </div>
      )
    case 'command':
      return (
        <div className={`gbo-command${item.error ? ' is-error' : ''}`} role="status">
          <div className="gbo-command-head">{item.command}</div>
          {item.running ? <div className="gbo-shimmer">Running…</div> : item.output ? <pre>{item.output}</pre> : null}
        </div>
      )
    case 'aside':
      return <AsideCard item={item} controller={controller} />
    case 'error':
      return <div className="notice is-error gbo-error">{item.text}</div>
    case 'turn-error':
      return <TurnErrorCard item={item} bot={bot} controller={controller} />
    case 'undo-note':
      return (
        <div className="system-event gbo-notice gbo-undo-note" role="status">
          {item.text}
        </div>
      )
    default:
      return null
  }
}

/** How close to the bottom still counts as "at the bottom" (stickToBottom.ts;
 *  re-exported, test/look9-card-scroll.test.mjs reads it here). */
export { STICK_PX }

/** Whether the user is looking at this transcript's newest messages: the
 *  window focused and visible, the transcript on screen, scrolled to its
 *  bottom (core/newMarker.js). */
function lookingAt(el: HTMLElement | null): boolean {
  const doc = el?.ownerDocument as any
  if (!el || !doc || !el.isConnected) return false
  if (doc.visibilityState === 'hidden') return false
  if (typeof doc.hasFocus === 'function' && !doc.hasFocus()) return false
  if (!el.clientHeight) return false
  return el.scrollHeight - el.scrollTop - el.clientHeight < STICK_PX
}

/** The NEW line: decided when the chat opens, kept while it is open, and fed
 *  focus, visibility and scroll changes so messages read on arrival never
 *  start one. Returns the id of the message it sits above, or null. */
function useNewLine(key: string, items: any[], ready: boolean, ref: React.RefObject<HTMLDivElement | null>) {
  const line = useStore(roster2.newLine)
  const latest = React.useRef({ key, items, ready })
  latest.current = { key, items, ready }
  const note = React.useCallback(() => {
    const { key: k, items: list, ready: ok } = latest.current
    noteTranscript(k, list, ok, lookingAt(ref.current))
  }, [ref])
  React.useEffect(() => {
    note()
  }, [key, items, ready, note])
  React.useEffect(() => {
    const win = (globalThis as any).window
    const doc = (globalThis as any).document
    win?.addEventListener?.('focus', note)
    doc?.addEventListener?.('visibilitychange', note)
    return () => {
      win?.removeEventListener?.('focus', note)
      doc?.removeEventListener?.('visibilitychange', note)
    }
  }, [note])
  return { id: line.markers[key] ?? null, note }
}

/** Your bubble's text (batch 43 item 4a): Markdown through the same
 *  owner-safe renderer as bot replies, typed line breaks kept; plain text
 *  when there is nothing to draw (core/userMarkdown.js). */
function UserText({ text }: { text: string }) {
  const source = React.useMemo(() => (looksLikeMarkdown(text) ? keepLineBreaks(text) : null), [text])
  if (source === null) return <div className="bubble__plain">{text}</div>
  return (
    <div className="md gbo-user-md">
      <Markdown text={source} />
    </div>
  )
}

/** The red NEW rule above the first unread bot message. */
export function NewLine() {
  return (
    <div className="gbo-new-line" role="separator" aria-label="New messages">
      <span>NEW</span>
    </div>
  )
}

/** Which chat a ChatWorkspace shows: the main tab, or an extra tab opened
 *  beside it (PARITY C26). */
const SlotContext = React.createContext<ChatSlot>(mainSlot)
const useController = () => React.useContext(SlotContext).controller()

function Transcript({ state, bot, meta, onPrefill }: { state: any; bot: any; meta: any; onPrefill?: (text: string) => void }) {
  const items = state.chat.items
  // A turn's thought and tool rows fold into one "Worked for" row unless the
  // work-rows preference shows them all (core/turnWork.js); helper cards and
  // edited files always show. Display only, the chat keeps every item.
  const showWork = useStore(app.showWork)
  const openFolds = useStore(app.openFolds)
  const foldPrefix = `${rowKey(bot)}|${String(state.storedId || '')}`
  const mine = React.useMemo(() => {
    // React identity (renderKey): the stored copy of a sent bubble replacing
    // it is not a new message of yours, so it does not pin again.
    for (let i = items.length - 1; i >= 0; i -= 1) if (items[i]?.kind === 'user') return String(items[i].renderKey ?? items[i].id)
    return ''
  }, [items])
  const latest = React.useMemo(() => {
    for (let i = items.length - 1; i >= 0; i -= 1) {
      const kind = items[i]?.kind
      if (kind === 'user' || kind === 'assistant') return String(items[i].renderKey ?? items[i].id)
    }
    return ''
  }, [items])
  const { ref, onScroll: onStickScroll, onContentResize, onReaderInput, pin, keepPlace, jump, unseen } = useStickToBottom(items, mine, latest)
  const newLine = useNewLine(rowKey(bot), items, state.phase === 'ready', ref)
  const onScroll = () => {
    onStickScroll()
    newLine.note()
  }
  const decorated = React.useMemo(
    () =>
      groupMessages(
        withNewMarker(
          withDividers(
            withTurnCards(
              withTurnWork(withoutSilence(withWorkTimes(withEmailDrafts(items), { busy: Boolean(state.chat.busy) })), {
                showWork,
                open: openFolds,
                busy: Boolean(state.chat.busy),
                subagents: state.chat.subagents,
                keyPrefix: foldPrefix,
                cwd: state.chat.cwd
              }),
              { busy: Boolean(state.chat.busy), retry: state.turnRetry }
            )
          ),
          newLine.id
        )
      ),
    [items, showWork, openFolds, foldPrefix, newLine.id, state.chat.busy, state.chat.subagents, state.chat.cwd, state.turnRetry]
  )
  const controller = useController()
  const answer = (requestId: string, choice: string) => void controller?.respondApproval(requestId, choice)
  const retry = (clientId: string) => void controller?.retry(clientId)
  const recheck = (clientId: string) => void controller?.recheck(clientId)
  const openStock = () => void openInBotMode(bot, 'Check whether your message arrived before sending anything again.')
  const activity = state.chat.busy ? activityLabel(state.chat, showWork) : ''
  // Live directives (Cards 7) belong to this open chat only: its bot, its
  // stored session, its controller. Cards in the last few messages poll.
  const recentKey = items.slice(-8).map((item: any) => item.id).join('|')
  const outer = React.useContext(DirectiveContext)
  const directives = React.useMemo<DirectiveScope | null>(
    () =>
      !controller
        ? outer
        : state.storedId
        ? {
            bot,
            sessionId: String(state.storedId),
            botName: displayName(bot, metaFor(bot)),
            sendIntent: (text: string, hooks?: IntentHooks) => controller.sendIntent(text, hooks),
            recent: new Set(recentKey.split('|'))
          }
        : null,
    [bot, state.storedId, controller, recentKey, outer]
  )

  // A block body on purpose: an effect's return value is its cleanup, and
  // `pin()` returns `true`, which React then called as a function when the
  // Transcript unmounted (switching bots): "destroy is not a function", the
  // live crash. test/loader-render.test.mjs covers it.
  React.useEffect(() => {
    pin()
  }, [state.storedId])

  return (
    <DirectiveContext.Provider value={directives}>
    <OverlayScroll
      wrapClassName="transcript-wrap gbo-transcript-scroll"
      className="transcript gbo-transcript"
      scrollRef={ref}
      onScroll={onScroll}
      onContentResize={onContentResize}
      onReaderInput={onReaderInput}
      overlay={
        unseen ? (
          <button type="button" className="jump-btn gbo-jump" aria-label="Jump to latest" title="Jump to latest" onClick={jump}>
            <IconChevronDown />
          </button>
        ) : null
      }
    >
      <div className="transcript__col gbo-column">
        {state.hasMore ? (
          <button type="button" className="btn btn--sm btn--secondary gbo-more" disabled={state.loadingMore} onClick={() => void keepPlace(() => controller?.loadEarlier())}>
            {state.loadingMore ? 'Loading…' : 'Show earlier messages'}
          </button>
        ) : null}
        {!items.length && state.phase === 'ready' ? (
          <div className="empty-chat">
            <BotAvatar shapeKey={rowKey(bot)} name={bot.name} meta={meta} size={80} />
            <div className="empty-chat__title">{displayName(bot, meta)}</div>
            <div className="empty-chat__sub">Send a message to start the conversation</div>
          </div>
        ) : null}
        {decorated.map((entry: any) => {
          const props = { bot, controller, busy: Boolean(state.chat.busy), onPrefill, onAnswer: answer, onRetry: retry, onRecheck: recheck, onOpen: openStock }
          if (entry.kind !== 'group') return <Item key={entry.renderKey ?? entry.id} item={entry} {...props} />
          // Tail corners count the group's bubbles only (a reasoning-only
          // reply draws none).
          const bubbles = entry.items.filter((item: any) => item.text)
          return (
            <div key={entry.id} className={`group is-${entry.side}`}>
              {entry.items.map((item: any) => (
                <Item key={item.renderKey ?? item.id} item={item} {...props} pos={item.text ? cornerClass(bubbles.indexOf(item), bubbles.length) : ''} />
              ))}
            </div>
          )
        })}
        {state.chat.waiting ? <WaitingCard waiting={state.chat.waiting} bot={bot} name={displayName(bot, meta)} controller={controller} /> : null}
        {activity ? (
          <div className="activity-line gbo-activity" role="status">
            <span className="activity-line__mark">
              <BotAvatar shapeKey={rowKey(bot)} name={bot.name} meta={meta} size={22} />
            </span>
            <span className="activity-line__text shimmer">{activity}…</span>
          </div>
        ) : null}
        {/* A failed attach is retried quietly while the idle refresh keeps
            the history current; only a chat still not attached after 10 s
            says so, and never with the gateway's raw error. */}
        {state.reconnecting && !state.runtimeId && state.phase === 'ready' ? (
          <div className="notice gbo-notice gbo-reconnecting" role="status">
            Reconnecting…
          </div>
        ) : null}
      </div>
    </OverlayScroll>
    </DirectiveContext.Provider>
  )
}

function Center({ state, bot }: { state: any; bot: any }) {
  const controller = useController()
  const slot = React.useContext(SlotContext)
  const name = displayName(bot, metaFor(bot))
  if (state.phase === 'no-chat') {
    return (
      <div className="gbo-center">
        <BotAvatar shapeKey={rowKey(bot)} name={bot.name} meta={metaFor(bot)} size={80} />
        <h2>No Bot Chat yet</h2>
        <p>{name} has no Bot Chat yet. Start it here; it is the same one forever-chat Hermes Bot Mode opens.</p>
        <button type="button" className="btn btn--primary" onClick={() => void controller?.create()}>
          Start Bot Chat
        </button>
      </div>
    )
  }
  if (state.phase === 'creating') {
    return (
      <div className="gbo-center">
        <BotAvatar shapeKey={rowKey(bot)} name={bot.name} meta={metaFor(bot)} size={72} working />
        <p>Starting {name}’s Bot Chat…</p>
      </div>
    )
  }
  if (state.phase === 'error') {
    // Retry on the roster's current row: a chat opened before its route
    // arrived holds a row without one, and retrying that row fails forever.
    const fresh = freshBot(bot)
    const retry = () => (fresh && fresh !== bot && !slot.extra ? selectBot(fresh) : void controller?.open())
    // Hermes Bot Mode is only offered with the bot's exact route: a bare
    // profile would open a same-named profile on this machine instead.
    const stockProblem = stockHandoffProblem(fresh || bot)
    return (
      <div className="gbo-center">
        <h2>Could not open {name}</h2>
        <p>{state.error}</p>
        {stockProblem ? <p>{stockProblem}. Hermes Bot Mode is not offered until it is.</p> : null}
        <div className="gbo-card-actions">
          <button type="button" className="btn btn--primary" onClick={retry}>
            Try again
          </button>
          {stockProblem ? null : (
            <button type="button" className="btn btn--secondary" onClick={() => void openInBotMode(fresh || bot)}>
              Open in Hermes Bot Mode
            </button>
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="gbo-center">
      <BotAvatar shapeKey={rowKey(bot)} name={bot.name} meta={metaFor(bot)} size={72} working />
      <p>Opening {name}’s chat…</p>
    </div>
  )
}

const NARROW_PANE_PX = 900

/** Track the workspace pane's own width (Hermes can dock a narrow pane in a
 *  wide window), so the profile panel turns into a drawer when it would not
 *  fit beside the chat (review r1 #9). */
function usePaneWidth(ref: React.RefObject<HTMLDivElement | null>, enabled = true) {
  // A layout effect: the narrow-drawer decision lands before the first
  // paint, so a docked panel never shows for one frame and then flips.
  React.useLayoutEffect(() => {
    const el = ref.current
    if (!enabled) return undefined
    const RO = (globalThis as any).ResizeObserver
    if (!el || typeof RO !== 'function') return
    const measure = (width: number) => {
      const narrow = width > 0 && width < NARROW_PANE_PX
      if (narrow !== app.narrow.get()) app.narrow.set(narrow)
    }
    const observer = new RO((entries: any[]) => measure(entries[0]?.contentRect?.width ?? el.clientWidth))
    observer.observe(el)
    measure(el.clientWidth)
    return () => observer.disconnect()
  }, [ref, enabled])
}

/** The hairline between the chat and the profile panel: drag to resize the
 *  panel (clamped, stored once on release), double-click for the default. */
function PanelSash({ rootRef }: { rootRef: React.RefObject<HTMLDivElement | null> }) {
  const width = useStore(app.panelWidth)
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    const target = event.currentTarget
    const resize = startPanelResize(event.clientX, rootRef.current?.clientWidth ?? Infinity)
    try {
      target.setPointerCapture(event.pointerId)
    } catch {
      /* capture is a nicety */
    }
    target.dataset.dragging = 'true'
    const move = (e: PointerEvent) => void resize.move(e.clientX)
    const end = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', end)
      target.removeEventListener('pointercancel', end)
      delete target.dataset.dragging
      resize.end()
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', end)
    target.addEventListener('pointercancel', end)
  }
  return (
    <div
      className="gbo-panel-sash"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the profile panel"
      aria-valuenow={width}
      title="Drag to resize. Double-click to reset."
      onPointerDown={onPointerDown}
      onDoubleClick={() => resetPanelWidth()}
    />
  )
}

/** The narrow-pane profile drawer is modal over the chat (review r2 #8): it
 *  takes focus, keeps Tab inside, makes the chat column inert, closes on an
 *  Escape pressed inside it (not on every Escape in the app), and gives
 *  focus back to the control that opened it. */
function ProfileDrawer({ bot, onClose, backgroundRef }: { bot: any; onClose: () => void; backgroundRef: React.RefObject<HTMLDivElement | null> }) {
  const ref = React.useRef<HTMLDivElement | null>(null)
  React.useEffect(() => {
    if (!ref.current) return
    return trapFocus(ref.current, { background: backgroundRef.current })
  }, [backgroundRef])
  return (
    <>
      <div className="gbo-scrim" aria-hidden="true" onClick={onClose} />
      <div
        className="gbo-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Profile"
        tabIndex={-1}
        ref={ref}
        onKeyDown={event => drawerKeyDown(event, ref.current, onClose)}
      >
        <button type="button" className="icon-btn icon-btn--bordered gbo-drawer-close" title="Close profile" aria-label="Close profile" onClick={onClose}>
          <IconX />
        </button>
        <ProfilePanel bot={bot} />
      </div>
    </>
  )
}

export function ChatWorkspace({ slot = mainSlot }: { slot?: ChatSlot } = {}) {
  const state = useStore(slot.chat)
  const selectedKey = useStore(app.selectedKey)
  const panelOpen = useStore(app.panelOpen)
  const narrow = useStore(app.narrow)
  const drawerOpen = useStore(app.drawerOpen)
  const panelWidth = useStore(app.panelWidth)
  const roster = useStore(app.roster)
  const rosterShown = useStore(app.rosterShown)
  // A name read from an SSH bot's own gateway (core/gatewayMeta.js).
  useStore(roster2.gatewayMeta)
  const rootRef = React.useRef<HTMLDivElement | null>(null)
  const draftRef = React.useRef<null | ((text: string, owner?: string) => void)>(null)
  const chatRef = React.useRef<HTMLDivElement | null>(null)
  usePaneWidth(rootRef, !slot.extra)
  const closeDrawer = React.useCallback(() => app.drawerOpen.set(false), [])
  const bot = state?.bot ? findBot(rowKey(state.bot)) || state.bot : findBot(selectedKey)
  // A chat tab showing the remembered bot opens its chat; the chat lives
  // while this tab does (closing the tab retires it, review r2 #5).
  const pending = !state && bot && !slot.extra ? rowKey(bot) : ''
  React.useEffect(() => {
    if (!pending || app.chat.get()) return
    const target = findBot(pending)
    if (target) selectBot(target, { openWorkspace: false })
  }, [pending])

  if (!bot || !state) {
    return (
      <div data-gbo-root="" className="gbo-ws" ref={rootRef}>
        <div className="gbo-center">
          <h2>Pick a bot</h2>
          <p>Choose a bot in the Bots sidebar to open its Bot Chat.</p>
        </div>
      </div>
    )
  }

  const meta = metaFor(bot)
  const name = displayName(bot, meta)
  // Your bubbles, the send button and the panel's switches wear the bot's
  // swatch (core/colors.js); a black bot keeps the theme's ink and primary.
  const style = botTintVars(botColor(bot.name, meta)) as React.CSSProperties | undefined
  const controller = slot.controller()
  const ready = state.phase === 'ready'
  // An extra tab (C26) is the chat only: its profile button fronts the main
  // tab's panel for that bot.
  const extra = slot.extra
  const shown = extra ? false : narrow ? drawerOpen : panelOpen
  const togglePanel = () =>
    extra ? selectBot(bot) : narrow ? app.drawerOpen.set(!drawerOpen) : setPanelOpen(!panelOpen)
  const completeSlash = (text: string) => controller?.completeSlash(text) ?? Promise.resolve({ items: [], replaceFrom: 0 })

  const view = (
    <div data-gbo-root="" className={`gbo-ws${narrow && !extra ? ' is-narrow' : ''}`} style={style} ref={rootRef}>
      <main className="chat gbo-chat" ref={chatRef}>
        <header className="chat__header gbo-head">
          {/* Hermes's sidebar is collapsed: its toggle comes here, past the
              window's traffic lights. */}
          {!extra && !rosterShown && canToggleSidebar() ? (
            <div className="gbo-head-left">
              <button type="button" className="icon-btn icon-btn--plain" title="Show sidebar (⌘B)" aria-label="Show sidebar" onClick={() => void toggleSidebar()}>
                <IconSidebar />
              </button>
            </div>
          ) : null}
          <span className="chat__pill-anchor">
            <button type="button" className="chat__pill gbo-head-pill" title={`${name}: profile`} aria-expanded={shown} onClick={togglePanel}>
              <BotAvatar shapeKey={rowKey(bot)} name={bot.name} meta={meta} size={27} working={Boolean(state.chat.busy)} />
              <span className="chat__pill-name">{name}</span>
            </button>
          </span>
          <div className="chat__header-right gbo-head-right">
            {/* The reference header: a details toggle only while the panel
                is closed (the panel closes from its own X or the pill),
                then Share. */}
            {!extra && !shown ? (
              <button type="button" className="icon-btn icon-btn--bordered gbo-panel-toggle" title="Show profile" aria-label="Show profile" aria-expanded={false} onClick={togglePanel}>
                <IconPanel />
              </button>
            ) : null}
            <MenuButton
              label="Share"
              className="share-btn"
              entries={[{ label: 'Open another chat beside this one', icon: <IconOpen />, onSelect: () => openBotInNewTab(bot) }]}
            >
              Share
            </MenuButton>
          </div>
        </header>
        {ready ? <Transcript state={state} bot={bot} meta={meta} onPrefill={text => draftRef.current?.(text, draftOwnerKey(bot))} /> : <Center state={state} bot={bot} />}
        <Composer
          key={rowKey(bot)}
          bot={bot}
          name={name}
          busy={Boolean(state.chat.busy)}
          disabled={!ready || Boolean(state.checking)}
          roster={roster.rows}
          stopError={state.stopError}
          blocked={state.sendBlocked}
          draftRef={draftRef}
          onSend={(text, attachments, options) =>
            controller?.sendDraft(text, attachments, options) ?? Promise.resolve({ ok: false, delivery: 'not-sent', error: 'This chat is closed' })
          }
          onSlash={text => controller?.runSlash(text) ?? Promise.resolve({ ok: false })}
          onCompleteSlash={completeSlash}
          onRestored={clientId => controller?.dropFailed(clientId)}
          onDiscard={id => void controller?.discardStaged([id])}
          onStop={() => void controller?.interrupt()}
          answering={state.chat.waiting?.kind === 'clarify'}
          onAnswer={text => controller?.answerClarifyText(text) ?? Promise.resolve({ ok: false, error: 'This chat is closed' })}
          items={state.chat.items}
        />
      </main>
      {extra ? null : narrow ? drawerOpen ? <ProfileDrawer bot={bot} onClose={closeDrawer} backgroundRef={chatRef} /> : null : panelOpen ? (
        <div className="details gbo-panel-dock" style={{ width: panelWidth }}>
          <PanelSash rootRef={rootRef} />
          <div className="gbo-drag-band" aria-hidden="true" />
          <ProfilePanel bot={bot} onClose={() => setPanelOpen(false)} />
        </div>
      ) : null}
    </div>
  )
  return <SlotContext.Provider value={slot}>{view}</SlotContext.Provider>
}
