// Right panel: big avatar and name, scheduled jobs (create / edit / run /
// remove / detail, on/off switches), the bot's computer, its model (one row
// that opens the model picker), its approval mode and its profile. Slack (SlackSetup.tsx), under the
// jobs: a Suggested "Add to Slack" card while the profile has no Slack, or a
// "Slack · <status>" card once it has; never both. Markup uses the reference
// layout's details-panel class names (details__top, details__identity,
// section-label, panel-card, panel-row, toggle; see styles-ref.ts); the
// gbo-* classes are hooks.

import * as React from 'react'

import { isLegacyDelegatedRoutine, routineTitle } from '../core/cronOps.js'
import { computerCard } from '../core/screenThumb.js'
import { displayName, handleOf, rowKey } from '../core/roster.js'
import { app, backToOverride, loadCron, metaFor, openComputerViewer, openRoom, toggleCron } from './app'
import { BotAvatar } from './Avatar'
import { RosterDialogs } from './BotDialogs'
import { IconChevronDown, IconClock, IconPlus, IconScreen, IconX } from './icons'
import { IconEdit, IconPlay, IconRefresh, IconSettings, IconTrash, IconUsers } from './iconsRoster'
import { botFor, openNewGroupForm } from './Rooms'
import { openDialog, roster2 } from './rosterStores'
import { APPROVAL_DESCRIPTIONS, APPROVAL_LABELS, APPROVAL_MODES, APPROVAL_TITLE } from '../core/approvalMode.js'
import { Select } from './kit'
import { loadBotApprovalMode, loadBotModel, loadBotModelSettings, runJob, setBotApprovalMode } from './rosterActions'
import { openBotScreen, useScreenThumb } from './Screen'
import { SlackStatusCard, SuggestedSlack } from './SlackSetup'
import { TriggersSection } from './Triggers'
import { PermissionsSection } from './Permissions'
import { MemorySection } from './Memory'
import { useStore } from './store'
import { OverlayScroll } from './OverlayScroll'

function jobWhen(job: any): string {
  const schedule = String(job?.schedule || '').trim()
  const paused = job?.enabled === false || job?.state === 'paused'
  if (paused) return schedule && schedule !== '?' ? `Paused · ${schedule}` : 'Paused'
  if (job?.next_run_at) {
    const next = new Date(job.next_run_at)
    if (!Number.isNaN(next.getTime())) {
      const when = next.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })
      return schedule && schedule !== '?' ? `${schedule} · next ${when}` : `Next ${when}`
    }
  }
  return schedule && schedule !== '?' ? schedule : ''
}

/** One row: "Model", the bot's configured model, a chevron; opens the
 *  model picker (BotDialogs ModelDialog). */
function ModelCard({ bot }: { bot: any }) {
  const key = rowKey(bot)
  const current = useStore(roster2.models)[key]
  React.useEffect(() => {
    void loadBotModel(bot)
    // Effort and speed too, so the model sheet opens with all four values.
    void loadBotModelSettings(bot)
  }, [key])
  const value = current?.loaded ? current.model || 'Default' : current?.error ? 'Unavailable' : '…'
  const title = current?.loaded ? `Model: ${current.model ? [current.provider, current.model].filter(Boolean).join(' · ') : 'the profile’s default'}` : current?.error ? `Model: could not read it (${current.error})` : 'Model'
  return (
    <section className="gbo-panel-section gbo-model-section">
      <div className="panel-card gbo-panel-box">
        <button type="button" className="panel-row panel-row--setting gbo-model-row" title={title} aria-label={`Model: ${value}. Change the model`} onClick={() => openDialog({ kind: 'model', bot })}>
          <span className="panel-row__title">Model</span>
          <span className="gbo-model-value">
            <span className="gbo-model-name">{value}</span>
            <IconChevronDown />
          </span>
        </button>
      </div>
    </section>
  )
}

const APPROVAL_OPTIONS = APPROVAL_MODES.map(m => [m, (APPROVAL_LABELS as any)[m]] as [string, string])

/** The bot's approval mode (Manual / Smart / Off), the control stock keeps in
 *  the status bar the override hides. Read from the bot's own profile when the
 *  panel opens and when the window regains focus; written to that profile
 *  only. Hidden when the bot's gateway has no approvals.mode. */
export function ApprovalCard({ bot }: { bot: any }) {
  const key = rowKey(bot)
  const state = useStore(roster2.approvals)[key]
  React.useEffect(() => {
    void loadBotApprovalMode(bot)
    const win: any = typeof window === 'undefined' ? null : window
    const doc: any = typeof document === 'undefined' ? null : document
    const again = () => {
      if (doc?.visibilityState === 'hidden') return
      void loadBotApprovalMode(bot)
    }
    win?.addEventListener?.('focus', again)
    doc?.addEventListener?.('visibilitychange', again)
    return () => {
      win?.removeEventListener?.('focus', again)
      doc?.removeEventListener?.('visibilitychange', again)
    }
  }, [key])
  if (!state || state.status === 'unsupported') return null
  const mode = state.mode || ''
  const hint = state.status === 'error' && !mode ? `Could not read it (${state.error})` : mode ? (APPROVAL_DESCRIPTIONS as any)[mode] : 'Loading…'
  return (
    <section className="gbo-panel-section gbo-approvals-section">
      <div className="panel-card gbo-panel-box">
        <div className="panel-row panel-row--setting gbo-approvals-row">
          <span className="panel-row__title">{APPROVAL_TITLE}</span>
          <Select
            label={APPROVAL_TITLE}
            value={mode}
            disabled={!mode}
            options={mode ? APPROVAL_OPTIONS : [['', '…'], ...APPROVAL_OPTIONS]}
            onChange={value => void setBotApprovalMode(bot, value)}
          />
        </div>
        <div className="gbo-approvals-hint">{hint}</div>
      </div>
    </section>
  )
}

/** The thumbnail on the Computer card's right: the sleeping face (asleep or
 *  unavailable), the viewer's last still (awake), a screen glyph (awake, no
 *  still yet) or an empty tile (status not read yet). */
function ComputerThumb({ card }: { card: ReturnType<typeof computerCard> }) {
  if (card.thumb === 'shot')
    return (
      <span className="computer-thumb has-shot gbo-computer-thumb" data-thumb="shot">
        <img src={card.src!} alt="" draggable={false} />
      </span>
    )
  if (card.thumb === 'glyph')
    return (
      <span className="computer-thumb gbo-computer-thumb is-glyph" data-thumb="glyph" aria-hidden="true">
        <IconScreen />
      </span>
    )
  if (card.thumb === 'sleep')
    return (
      <span className="computer-thumb gbo-computer-thumb is-sleep" data-thumb="sleep" aria-hidden="true">
        <span className="computer-thumb__face">
          <i />
          <i />
        </span>
        <span className="computer-thumb__z1">z</span>
        <span className="computer-thumb__z2">z</span>
      </span>
    )
  return <span className="computer-thumb gbo-computer-thumb is-blank" data-thumb="blank" aria-hidden="true" />
}

/** Computer: one card, "Bot’s computer" over its status, the thumbnail on
 *  the right (Grok Bot's Computer card); a click opens the viewer. The
 *  card never asks the gateway for anything itself (core/screenThumb.js). */
function ComputerCard({ bot, status }: { bot: any; status: any }) {
  const frame = useScreenThumb(bot)
  const card = computerCard(status, frame)
  return (
    <div className="panel-card gbo-panel-box">
      <button
        type="button"
        className="panel-row panel-row--computer gbo-computer-card"
        data-state={card.state}
        title={`Bot’s computer · ${card.label}`}
        aria-label={`Bot’s computer: ${card.label}. Open it`}
        onClick={() => openBotScreen(bot)}
      >
        <span className="panel-row__text">
          <span className="panel-row__title">Bot’s computer</span>
          <span className="panel-row__sub">{card.label}</span>
        </span>
        <ComputerThumb card={card} />
      </button>
    </div>
  )
}

/** `onClose` draws the panel's own round close button (top right); the
 *  narrow drawer brings its own instead. */
export function ProfilePanel({ bot, onClose }: { bot: any; onClose?: () => void }) {
  const cron = useStore(app.cron)
  const screen = useStore(app.screen)
  const cv = useStore(app.computerViewer)
  const running = useStore(roster2.running)
  useStore(app.roster)
  useStore(roster2.metaWrites)
  useStore(roster2.gatewayMeta)
  const rooms = useStore(app.rooms)
  const botRooms = rooms.loaded && rooms.route ? rooms.rooms.filter((room: any) =>
          (room.members || []).some((m: any) => {
            const member = botFor(String(m.profile || m.member_id), rooms.route)
            return Boolean(member) && rowKey(member) === rowKey(bot)
          })
        )
      : []
  const meta = metaFor(bot)
  const name = displayName(bot, meta)
  const subtitle = [handleOf(bot), meta?.title && meta.title !== name ? meta.title : bot?.title].filter(Boolean).join(' · ')
  const description = String(meta?.description || bot?.description || '').trim()
  // The store holds one bot's jobs: drawn only under that bot (review r2 #1).
  const mine = cron.key === rowKey(bot)
  const jobs = mine && Array.isArray(cron.jobs) ? cron.jobs : []
  const loading = !mine || cron.loading
  const cronError = mine ? cron.error : null
  const status = screen.key === rowKey(bot) ? screen.status : null

  return (
    <OverlayScroll as="aside" wrapClassName="details__scroll gbo-panel-scroll" className="details__body gbo-panel" aria-label={`${name} profile`}>
      <div className="details__top">
        {onClose ? (
          <button type="button" className="icon-btn icon-btn--bordered gbo-panel-close" title="Close profile" aria-label="Close profile" onClick={onClose}>
            <IconX />
          </button>
        ) : null}
      </div>
      <div className="details__identity gbo-panel-hero">
        <BotAvatar shapeKey={rowKey(bot)} name={bot.name} meta={meta} size={71} />
        <div className="details__name gbo-panel-name" title={name}>
          {name}
        </div>
        {subtitle ? <div className="gbo-panel-sub">{subtitle}</div> : null}
        {description ? <div className="gbo-panel-sub">{description}</div> : null}
      </div>
      <div className="details__sections">

      {/* Batch 43: the bot's own webhook triggers, right above its schedule
          (Slack keeps its place between the jobs and Computer). */}
      <TriggersSection bot={bot} />

      <section className="gbo-panel-section">
        <div className="section-label section-label--row gbo-panel-label">
          <span>Scheduled</span>
          <span className="gbo-label-actions">
            <button type="button" className="icon-btn icon-btn--plain" title="New scheduled job" aria-label="New scheduled job" onClick={() => openDialog({ kind: 'cron-edit', bot, job: null })}>
              <IconPlus />
            </button>
            <button type="button" className="icon-btn icon-btn--plain" title="Reload" aria-label="Reload scheduled jobs" onClick={() => void loadCron(bot)}>
              <IconRefresh />
            </button>
          </span>
        </div>
        <div className="panel-card gbo-panel-box">
          {loading && !jobs.length ? <div className="panel-empty gbo-panel-empty">Loading…</div> : null}
          {cronError ? <div className="panel-empty gbo-panel-empty">Could not load jobs: {cronError}</div> : null}
          {!loading && !cronError && !jobs.length ? <div className="panel-empty gbo-panel-empty">No scheduled jobs yet.</div> : null}
          {jobs.map((job: any) => {
            const id = String(job.job_id)
            const legacy = isLegacyDelegatedRoutine(job)
            const on = !legacy && job.enabled !== false && job.state !== 'paused'
            const error = job.last_error || job.last_fire_error || job.last_delivery_error
            const title = routineTitle(job)
            return (
              <div key={id} className="panel-row panel-row--routine gbo-job">
                <span className="panel-row__icon">
                  <IconClock />
                </span>
                <button type="button" className="panel-row__text gbo-job-open gbo-job-main" title={job.prompt_preview || title} onClick={() => openDialog({ kind: 'cron-detail', bot, job })}>
                  <span className="panel-row__title gbo-job-name">{title}</span>
                  <span className="panel-row__sub gbo-job-when">{running[id] ? 'Running now…' : jobWhen(job)}</span>
                  {legacy ? <span className="panel-row__sub gbo-job-error">Old delegated job: recreate it to switch it on</span> : error ? <span className="panel-row__sub gbo-job-error" title={String(error)}>Last run failed</span> : null}
                </button>
                <span className="gbo-job-actions">
                  <button type="button" className="icon-btn icon-btn--plain" title="Run now" aria-label={`Run ${title} now`} disabled={Boolean(running[id])} onClick={() => void runJob(bot, job)}>
                    <IconPlay />
                  </button>
                  <button type="button" className="icon-btn icon-btn--plain" title="Edit" aria-label={`Edit ${title}`} onClick={() => openDialog({ kind: 'cron-edit', bot, job })}>
                    <IconEdit />
                  </button>
                  <button type="button" className="icon-btn icon-btn--plain" title="Delete" aria-label={`Delete ${title}`} onClick={() => openDialog({ kind: 'cron-remove', bot, job })}>
                    <IconTrash />
                  </button>
                </span>
                <button
                  type="button"
                  role="switch"
                  className={`toggle gbo-switch${on ? ' is-on' : ''}`}
                  aria-checked={on}
                  aria-label={`${on ? 'Pause' : 'Resume'} ${title}`}
                  disabled={Boolean(cron.busy?.[id]) || legacy}
                  onClick={() => void toggleCron(bot, job)}
                >
                  <span className="toggle__knob" />
                </button>
              </div>
            )
          })}
        </div>
      </section>

      {/* Slack: one of the two, under the jobs and above Computer. */}
      <SuggestedSlack bot={bot} />
      <SlackStatusCard bot={bot} />

      <section className="gbo-panel-section">
        <div className="section-label gbo-panel-label">
          <span>Computer</span>
        </div>
        <ComputerCard bot={bot} status={status} />
        {/* The kit's separate Computer viewer plugin (P5), when it is loaded:
            its own card under the bot's computer. */}
        {cv.present ? (
          <div className="panel-card gbo-panel-box">
            <button type="button" className="panel-row panel-row--link gbo-panel-link" title={`Computer viewer · ${cv.visible ? 'Showing' : 'Hidden'}`} onClick={openComputerViewer}>
              <span className="panel-row__glyph">
                <IconScreen />
              </span>
              <span className="panel-row__title">Computer viewer · {cv.visible ? 'Showing' : 'Hidden'}</span>
              <span className={`gbo-status-dot${cv.visible ? ' is-on' : ''}`} />
            </button>
          </div>
        ) : null}
      </section>

      <ModelCard bot={bot} />
      <ApprovalCard bot={bot} />
      {/* Batch 43: the standing allow / block lists, under the mode they refine. */}
      <PermissionsSection bot={bot} />
      {/* Batch 43: what the bot keeps about the work and about you. */}
      <MemorySection bot={bot} />

      <section className="gbo-panel-section">
        <div className="section-label gbo-panel-label">
          <span>Profile</span>
        </div>
        <div className="panel-card gbo-panel-box">
          <button type="button" className="panel-row panel-row--link gbo-panel-link" title="Edit profile and avatar" onClick={() => openDialog({ kind: 'edit', bot })}>
            <span className="panel-row__glyph"><IconEdit /></span>
            <span className="panel-row__title">Edit profile and avatar</span>
          </button>
          <button type="button" className="panel-row panel-row--link gbo-panel-link" title="Skills, tools, MCP and model" onClick={() => openDialog({ kind: 'config', bot })}>
            <span className="panel-row__glyph"><IconSettings /></span>
            <span className="panel-row__title">Skills, tools, MCP and model</span>
          </button>
          <button type="button" className="panel-row panel-row--link gbo-panel-link" title="Groups" onClick={() => openDialog({ kind: 'groups', bot })}>
            <span className="panel-row__glyph"><IconUsers /></span>
            <span className="panel-row__title">Groups</span>
          </button>
          {/* R14: this bot's gateway group chats, native (no hand-off). */}
          {botRooms.map((room: any) => (
            <button key={room.room_id} type="button" className="panel-row panel-row--link gbo-panel-link" title={`Open the group chat ${room.name}`} onClick={() => openRoom(rooms.route, room)}>
              <span className="panel-row__glyph"><IconUsers /></span>
              <span className="panel-row__title">{room.name}</span>
            </button>
          ))}
          {rooms.loaded && rooms.route ? (
            <button
              type="button"
              className="panel-row panel-row--link gbo-panel-link"
              title="New group chat…"
              onClick={() => {
                openNewGroupForm()
                backToOverride()
              }}
            >
              <span className="panel-row__glyph"><IconPlus /></span>
              <span className="panel-row__title">New group chat…</span>
            </button>
          ) : null}
        </div>
      </section>
      </div>
      <RosterDialogs />
    </OverlayScroll>
  )
}
