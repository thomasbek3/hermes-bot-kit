// The left sidebar: a top row (sidebar toggle, search, +), the search field
// with the roster filters, pinned bots, sections, bot rows (avatar, name,
// preview), the Hidden section, and a footer row. A row click opens the bot's
// Bot Chat in the chat tab; right-click (or ⋯) opens its menu. Markup uses the
// reference layout's class names (sidebar, bot-row, pinned, account; see
// styles-ref.ts); the gbo-* classes are hooks.

import * as React from 'react'

import { botAttentionHint } from '../core/attention.js'
import { buildSections, displayName, handleOf, previewOf, rowKey, sourceUnreachable } from '../core/roster.js'
import { openChatWaitingKind, WAITING_UNKNOWN_TEXT, waitingText } from '../core/waiting.js'
import { pinState, withoutPinned } from '../core/pins.js'
import { deriveRosterView, unreachableSources } from '../core/rosterView.js'
import { shortAge } from '../core/time.js'
import { isSilenceReply } from '../core/silence.js'
import { footerPerson } from '../core/person.js'
import {
  app,
  canOpenSettings,
  canToggleSidebar,
  createSection,
  deleteOwnSection,
  dismissHostBanner,
  loadUserName,
  metaFor,
  openAppearanceSettings,
  openSettings,
  renameOwnSection,
  selectBot,
  toggleOwnSection,
  toggleSection,
  toggleSidebar,
  warmBot
} from './app'
import { BotAvatar } from './Avatar'
import { RosterDialogs } from './BotDialogs'
import { IconChevronDown, IconPin, IconPlus, IconSearch, IconSidebar } from './icons'
import { IconEyeOff, IconFilter, IconRefresh, IconSettings, IconWarn } from './iconsRoster'
import { Confirm, ContextMenuFor, MenuButton } from './kit'
import { attentionFor, retrySources } from './rosterActions'
import { botMenuEntries, filterMenuEntries, newMenuEntries, sectionMenuEntries } from './RosterMenus'
import { roster2 } from './rosterStores'
import { useStore } from './store'
import { RunningDot, UnreadDot } from './Unread'
import { UnreadPills, useUnreadPill } from './UnreadPill'
import { OverlayScroll } from './OverlayScroll'
import { RoomsSection } from './Rooms'

function useNow(ms = 30_000) {
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

function BotRow({
  bot,
  selected,
  working,
  livePreview,
  now,
  hidden = false,
  waiting = ''
}: {
  bot: any
  selected: boolean
  working: boolean
  livePreview: string
  now: number
  hidden?: boolean
  /** "Waiting for …" when the bot is blocked on the person (core/waiting.js). */
  waiting?: string
}) {
  const meta = metaFor(bot)
  const name = displayName(bot, meta)
  const { preview, at } = previewOf(bot)
  const dim = sourceUnreachable(bot)
  const line = waiting || (working ? 'Working…' : livePreview || preview || handleOf(bot))
  const age = at ? shortAge(at, now) : ''
  const attention = attentionFor(bot)
  const entries = botMenuEntries(bot)
  return (
    <div className="gbo-row-wrap">
      <ContextMenuFor entries={entries}>
        <button
          type="button"
          className={`bot-row gbo-row${selected ? ' is-selected' : ''}${dim ? ' is-dim' : ''}${hidden ? ' is-hidden' : ''}`}
          aria-current={selected ? 'true' : undefined}
          title={dim ? `${name} (its connection is not reachable)` : age ? `${name} · ${age}` : name}
          onClick={() => selectBot(bot)}
          onPointerEnter={() => warmBot(bot)}
        >
          {/* Hermes's running cue sits on the avatar; the unread dot at the
              row's right edge (Unread.tsx). */}
          <span className="bot-row__avatar gbo-row-face">
            <BotAvatar shapeKey={rowKey(bot)} name={bot.name} meta={meta} size={40} working={working} />
            <RunningDot bot={bot} />
          </span>
          <span className="bot-row__text gbo-row-main">
            <span className="gbo-row-line">
              <span className="bot-row__name gbo-row-name">{name}</span>
              {meta?.pinned ? <IconPin /> : null}
              {hidden ? (
                <span className="gbo-row-flag" title="Hidden from the roster">
                  <IconEyeOff />
                </span>
              ) : null}
              {attention ? (
                <span className="gbo-attn" role="img" aria-label="needs attention" title={botAttentionHint(attention.reason)}>
                  <IconWarn />
                </span>
              ) : null}
            </span>
            <span className={`bot-row__preview gbo-row-preview${waiting ? ' is-waiting' : working ? ' is-working' : ''}`}>{line}</span>
          </span>
          {/* Grok Bot's unread dot: blue, at the row's right edge. */}
          <UnreadDot bot={bot} />
        </button>
      </ContextMenuFor>
      <MenuButton entries={entries} label={`Actions for ${name}`} className="icon-btn gbo-row-more" />
    </div>
  )
}

/** The inline name field of a section (a new one, or a rename): Enter or
 *  leaving the field saves, Escape cancels, an empty name saves nothing. A
 *  menu that just closed hands focus back to its trigger; a blur in the
 *  first moments is that, not the user leaving, so the field takes focus
 *  back. */
function SectionNameField({ initial = '', label, onCommit, onCancel }: { initial?: string; label: string; onCommit: (name: string) => void; onCancel: () => void }) {
  const [value, setValue] = React.useState(initial)
  const ref = React.useRef<HTMLInputElement | null>(null)
  const done = React.useRef(false)
  const mountedAt = React.useRef(Date.now())
  React.useEffect(() => {
    const focus = () => {
      if (done.current) return
      ref.current?.focus()
      ref.current?.select()
    }
    focus()
    const id = setTimeout(focus, 60)
    return () => clearTimeout(id)
  }, [])
  const finish = (save: boolean) => {
    if (done.current) return
    done.current = true
    const name = (ref.current?.value ?? value).trim()
    if (save && name) onCommit(name)
    else onCancel()
  }
  return (
    <div className="gbo-section-edit">
      <input
        ref={ref}
        className="gbo-section-input"
        aria-label={label}
        placeholder="Section name"
        value={value}
        onChange={event => setValue(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter') {
            event.preventDefault()
            finish(true)
          } else if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            finish(false)
          }
        }}
        onBlur={() => {
          if (Date.now() - mountedAt.current < 400) {
            setTimeout(() => ref.current?.focus(), 0)
            return
          }
          finish(true)
        }}
      />
    </div>
  )
}

/** Avatar size for 1, 2, 3 or 4 pins across the sidebar (one pin is the
 *  reference's 60px tile at Hermes's zoom). */
const PIN_AVATAR = [67, 58, 52, 46]

/** A bot pinned to the top: a big round avatar with its name under it. A
 *  click opens its chat exactly as its row does; the row's menu is on
 *  right-click; the unread dot and the running cue sit on the avatar. */
function PinnedBot({ bot, size, selected, working }: { bot: any; size: number; selected: boolean; working: boolean }) {
  const meta = metaFor(bot)
  const name = displayName(bot, meta)
  const dim = sourceUnreachable(bot)
  return (
    <div className="gbo-pin-wrap">
      <ContextMenuFor entries={botMenuEntries(bot)}>
        <button
          type="button"
          className={`pinned__tile gbo-pin${selected ? ' is-selected' : ''}${dim ? ' is-dim' : ''}`}
          aria-current={selected ? 'true' : undefined}
          title={dim ? `${name} (its connection is not reachable)` : name}
          onClick={() => selectBot(bot)}
          onPointerEnter={() => warmBot(bot)}
        >
          <span className="pinned__avatar gbo-row-face gbo-pin-face">
            <BotAvatar shapeKey={rowKey(bot)} name={bot.name} meta={meta} size={size} working={working} />
            <RunningDot bot={bot} />
            <UnreadDot bot={bot} />
          </span>
          <span className="pinned__label gbo-pin-name">{name}</span>
        </button>
      </ContextMenuFor>
    </div>
  )
}

/** Tell the chat header whether the roster is on screen: a collapsed
 *  sidebar leaves the pane zero wide. Unmounting says nothing (Hermes may
 *  just be showing another sidebar tab). */
function useRosterShown(ref: React.RefObject<HTMLDivElement | null>) {
  React.useEffect(() => {
    app.rosterShown.set(true)
    const el = ref.current
    const RO = (globalThis as any).ResizeObserver
    let observer: any = null
    if (el && typeof RO === 'function') {
      observer = new RO((entries: any[]) => {
        const width = entries[0]?.contentRect?.width ?? el.clientWidth
        app.rosterShown.set(width > 0)
      })
      observer.observe(el)
    }
    return () => observer?.disconnect()
  }, [ref])
}

/** Mark the roster while it is driven by the pointer (data-gbo-pointer), so
 *  a focus that Chromium still calls :focus-visible after a click, a closed
 *  menu or a dialog's focus hand-back draws no ring on the selected pin or
 *  row. Tab or an arrow key clears it: keyboard focus keeps its ring. */
const NAV_KEYS = new Set(['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'])
function usePointerMode(ref: React.RefObject<HTMLDivElement | null>) {
  React.useEffect(() => {
    const el = ref.current
    const doc = el?.ownerDocument
    if (!el || !doc) return
    const onPointer = () => el.setAttribute('data-gbo-pointer', '')
    const onKey = (event: KeyboardEvent) => {
      if (NAV_KEYS.has(event.key)) el.removeAttribute('data-gbo-pointer')
    }
    doc.addEventListener('pointerdown', onPointer, true)
    doc.addEventListener('keydown', onKey, true)
    return () => {
      doc.removeEventListener('pointerdown', onPointer, true)
      doc.removeEventListener('keydown', onKey, true)
    }
  }, [ref])
}

/** Batch 43 item 0: shown once, only when this Hermes gives the plugin no
 *  way to switch the redesigned interface off itself (core/hostSettings.js). */
export function HostSettingsBanner() {
  const show = useStore(app.hostBanner)
  if (!show) return null
  return (
    <div className="gbo-source-retry gbo-host-banner" role="status">
      <IconWarn />
      <span>Grokbot looks right with Hermes’s classic interface: turn “Redesigned interface” off in Appearance.</span>
      <button type="button" className="gbo-link-btn" onClick={openAppearanceSettings}>
        Open Appearance
      </button>
      <button type="button" className="gbo-link-btn" onClick={dismissHostBanner}>
        Dismiss
      </button>
    </div>
  )
}

export function RosterPane() {
  useStore(app.roster)
  const query = useStore(app.query)
  const collapsed = useStore(app.collapsed)
  const selectedKey = useStore(app.selectedKey)
  const chat = useStore(app.chat)
  const filters = useStore(roster2.filters)
  const hiddenExpanded = useStore(roster2.hiddenExpanded)
  const retrying = useStore(roster2.retrying)
  useStore(roster2.metaWrites)
  useStore(roster2.gatewayMeta)
  useStore(roster2.attention)
  const waitingRows = useStore(roster2.waiting)
  // Rows' menus say "Mark as read" or "Mark as unread" from the dot's store.
  useStore(roster2.unread)
  const pins = useStore(app.pinnedBots)
  const ownSections = useStore(app.sections)
  const sectionEdit = useStore(roster2.sectionEdit)
  const sectionDelete = useStore(roster2.sectionDelete)
  const person = footerPerson(useStore(app.userName))
  React.useEffect(() => loadUserName(), [])
  const [searching, setSearching] = React.useState(false)
  const now = useNow()
  const rootRef = React.useRef<HTMLDivElement | null>(null)
  const scrollRef = React.useRef<any>(null)
  const unreadPill = useUnreadPill(scrollRef)
  useRosterShown(rootRef)
  usePointerMode(rootRef)
  const roster = app.roster.get()
  const workingKey = chat && chat.chat?.busy ? rowKey(chat.bot) : ''
  // R14 group rooms are the roster's group rows (R6 Groups only / Bots only).
  const rooms = useStore(app.rooms)
  const groupCount = rooms.loaded && rooms.route ? rooms.rooms.length : 0
  const showGroups = filters.kind !== 'bots'
  const view = deriveRosterView(roster.rows, { metaFor, filters, query, workingKey, keyOf: rowKey, sources: roster.sources, hiddenExpanded, groupCount, now })
  // Pins show on top unless a search or filter narrows the list (then every
  // match is listed in its section as usual); a pinned bot is not listed twice.
  const pinned = view.hasConstraint ? null : pinState(pins, (roster.rows || []).filter((bot: any) => !bot?.ghost), rowKey)
  const listed = pinned ? withoutPinned(view.rows, pinned, rowKey) : view.rows
  const hiddenListed = pinned ? withoutPinned(view.hidden, pinned, rowKey) : view.hidden
  // Own sections stay listed while empty (so a new one can be filled), but
  // not while a search or filter narrows the list.
  const list = buildSections(listed, { metaFor, sections: ownSections, query: '', keepEmpty: !view.hasConstraint })
  const ownCount = list.filter((section: any) => section.own).length
  const newSectionField =
    sectionEdit?.kind === 'new' ? (
      <SectionNameField
        key="new-section"
        label="New section name"
        onCommit={name => {
          createSection(name)
          roster2.sectionEdit.set(null)
        }}
        onCancel={() => roster2.sectionEdit.set(null)}
      />
    ) : null
  const unreachable = unreachableSources(view.gatewayOptions)
  const livePreview = (() => {
    if (!chat) return ''
    const items = chat.chat?.items || []
    for (let i = items.length - 1; i >= 0; i -= 1) {
      const item = items[i]
      if ((item.kind === 'assistant' || item.kind === 'user') && item.text && !(item.kind === 'assistant' && isSilenceReply(item.text))) return item.text.replace(/\s+/g, ' ').trim()
    }
    return ''
  })()
  const chatKey = chat ? rowKey(chat.bot) : ''
  // What the open chat waits on (exact), else what the background pass found.
  const openWaiting = chat ? waitingText(openChatWaitingKind(chat)) : ''
  const rowWaiting = (key: string) => (key === chatKey ? openWaiting : waitingRows[key] ? WAITING_UNKNOWN_TEXT : '')
  const row = (bot: any, hidden = false) => {
    const key = rowKey(bot)
    return (
      <BotRow
        key={`${hidden ? 'hidden:' : ''}${key}`}
        bot={bot}
        now={now}
        hidden={hidden}
        selected={key === selectedKey}
        working={key === workingKey}
        livePreview={key === chatKey ? livePreview : ''}
        waiting={rowWaiting(key)}
      />
    )
  }
  // The filters live in the search field (the reference's top row is only
  // toggle, search and +), which stays open while a filter is on.
  const showSearchBox = searching || Boolean(query) || Boolean(view.showFilters && view.activeFilterCount)

  return (
    <div data-gbo-root="" className="sidebar gbo-roster" ref={rootRef}>
      {/* The top row shares the window's traffic-light row: empty space drags
          the window; sidebar toggle, search and + sit at its right end. */}
      <div className="sidebar__titlebar gbo-roster-top">
        <h2 className="gbo-roster-title">Bots</h2>
        <div className="sidebar__controls">
          {canToggleSidebar() ? (
            <button type="button" className="icon-btn icon-btn--plain" title="Hide sidebar (⌘B)" aria-label="Hide sidebar" onClick={() => void toggleSidebar()}>
              <IconSidebar />
            </button>
          ) : null}
          <button
            type="button"
            className={`icon-btn${showSearchBox ? ' is-on' : ''}`}
            title="Search bots"
            aria-label="Search bots"
            aria-expanded={showSearchBox}
            onClick={() => {
              setSearching(v => !v)
              if (showSearchBox) app.query.set('')
            }}
          >
            <IconSearch />
          </button>
          <MenuButton entries={newMenuEntries()} label="New bot or group" className="icon-btn">
            <IconPlus />
          </MenuButton>
        </div>
      </div>
      {showSearchBox ? (
        <div className="gbo-search-row">
          <label className="text-input gbo-search">
            <IconSearch />
            <input
              autoFocus={searching}
              placeholder="Search bots"
              value={query}
              onChange={event => app.query.set(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Escape') {
                  app.query.set('')
                  setSearching(false)
                }
              }}
            />
            {/* roster-pane-derivation.ts:219: filters show with >1 gateway, groups, 8+ rows or an active filter. */}
            {view.showFilters ? (
              <span className="gbo-search-filter">
                <MenuButton
                  entries={filterMenuEntries(view, groupCount)}
                  label={view.activeFilterCount ? `Filter roster, ${view.activeFilterCount} active` : 'Filter roster'}
                  className={`icon-btn icon-btn--plain${view.activeFilterCount ? ' has-filters' : ''}`}
                >
                  <IconFilter />
                </MenuButton>
                {view.activeFilterCount ? <span className="gbo-filter-count">{view.activeFilterCount}</span> : null}
              </span>
            ) : null}
          </label>
        </div>
      ) : null}
      {unreachable.length ? (
        <div className="gbo-source-retry" role="status">
          <IconWarn />
          <span>
            {unreachable.length === 1
              ? `${unreachable[0].label || unreachable[0].connectionId} is not reachable`
              : `${unreachable.length} connections are not reachable`}
          </span>
          <button type="button" className="gbo-link-btn" disabled={retrying} onClick={() => void retrySources()}>
            {retrying ? 'Retrying…' : 'Retry'}
          </button>
        </div>
      ) : null}
      <HostSettingsBanner />
      <OverlayScroll
        wrapClassName="gbo-roster-scroll"
        className="sidebar__scroll gbo-roster-list"
        role="list"
        scrollRef={scrollRef}
        // Before the rows in tab order; placed over the scroll area by CSS.
        before={<UnreadPills sides={unreadPill.sides} jump={unreadPill.jump} />}
      >
        {pinned?.shown.length ? (
          <div className={`pinned gbo-pins is-${pinned.shown.length}`} role="group" aria-label="Pinned bots">
            {pinned.shown.map((bot: any) => {
              const key = rowKey(bot)
              return <PinnedBot key={key} bot={bot} size={PIN_AVATAR[pinned.shown.length - 1]} selected={key === selectedKey} working={key === workingKey} />
            })}
          </div>
        ) : null}
        {roster.rows.length === 0 ? (
          <div className="gbo-roster-empty">
            {roster.origin === 'none' && !roster.error ? (
              'Loading bots…'
            ) : roster.error ? (
              <div className="gbo-empty-card">
                <span>Could not load bots: {roster.error}</span>
                <button type="button" className="gbo-btn is-small" disabled={retrying} onClick={() => void retrySources()}>
                  <IconRefresh />
                  {retrying ? 'Retrying…' : 'Retry now'}
                </button>
              </div>
            ) : (
              'No bots yet.'
            )}
          </div>
        ) : view.allHidden && !hiddenExpanded ? (
          <div className="gbo-empty-card">
            <strong>All bots are hidden</strong>
            <span>Hidden bots keep working; they are just not listed.</span>
            <button type="button" className="gbo-btn is-small" onClick={() => roster2.hiddenExpanded.set(true)}>
              Show hidden
            </button>
          </div>
        ) : list.length === 0 && hiddenListed.length === 0 && !pinned?.shown.length ? (
          filters.kind === 'groups' ? null : <div className="gbo-roster-empty" role="status">
            {query ? `No bot matches “${query}”.` : 'No bot matches these filters.'}
          </div>
        ) : (
          <>
            {ownCount === 0 ? newSectionField : null}
            {list.map((section: any, index: number) => {
              const isCollapsed = section.own ? section.collapsed : collapsed.includes(section.name)
              const renaming = section.own && sectionEdit?.kind === 'rename' && sectionEdit.id === section.id
              const head = renaming ? (
                <SectionNameField
                  initial={section.name}
                  label={`Rename ${section.name}`}
                  onCommit={name => {
                    renameOwnSection(section.id, name)
                    roster2.sectionEdit.set(null)
                  }}
                  onCancel={() => roster2.sectionEdit.set(null)}
                />
              ) : section.own || list.length > 1 || section.name !== 'Unassigned' ? (
                <ContextMenuFor entries={sectionMenuEntries(section)}>
                  <button
                    type="button"
                    className={`gbo-section-head${section.own ? ' is-own' : ''}`}
                    aria-expanded={!isCollapsed}
                    onClick={() => (section.own ? toggleOwnSection(section.id) : toggleSection(section.name))}
                  >
                    <IconChevronDown />
                    {section.name}
                    <span className="gbo-count">{section.bots.length}</span>
                  </button>
                </ContextMenuFor>
              ) : null
              return (
                <React.Fragment key={section.own ? `own:${section.id}` : `default:${section.name}`}>
                  <div role="group" aria-label={section.name} className="bot-list">
                    {head}
                    {isCollapsed ? null : section.bots.map((bot: any) => row(bot))}
                  </div>
                  {section.own && index === ownCount - 1 ? newSectionField : null}
                </React.Fragment>
              )
            })}
            {view.showHiddenSection ? (
              <div role="group" aria-label="Hidden" className="bot-list gbo-hidden-head">
                <button
                  type="button"
                  className="gbo-section-head"
                  aria-expanded={view.showHiddenRows}
                  disabled={view.hasConstraint}
                  onClick={() => roster2.hiddenExpanded.set(!hiddenExpanded)}
                >
                  <IconChevronDown />
                  Hidden
                  <span className="gbo-count">{view.hasConstraint ? view.hidden.length : view.hiddenCount}</span>
                </button>
                {view.showHiddenRows ? (hiddenListed.length ? hiddenListed.map((bot: any) => row(bot, true)) : <div className="gbo-roster-empty">No hidden bot matches.</div>) : null}
              </div>
            ) : null}
          </>
        )}
        {showGroups ? <RoomsSection query={query} /> : null}
      </OverlayScroll>
      <div className="sidebar__footer gbo-roster-foot" title={roster.rows.length ? `${roster.rows.length} bots` : undefined}>
        <div className="sidebar__fade" />
        <div className="account">
          <span className="account__btn">
            <span className="account__initials gbo-user-dot" aria-hidden="true">{person.initials}</span>
            {person.known ? <span className="account__name gbo-user-name">{person.name}</span> : null}
          </span>
        </div>
        {/* Only actions that really exist: Hermes Settings, when the host
            offers the plugin door to it. */}
        {canOpenSettings() ? (
          <button type="button" className="icon-btn gbo-foot-btn" title="Hermes settings" aria-label="Open Hermes settings" onClick={() => void openSettings()}>
            <IconSettings />
          </button>
        ) : null}
      </div>
      <RosterDialogs />
      <Confirm
        open={Boolean(sectionDelete)}
        title={`Delete “${sectionDelete?.name || ''}”?`}
        description={
          sectionDelete?.count === 1
            ? 'Its one bot goes back to its default section.'
            : `Its ${sectionDelete?.count || 0} bots go back to their default sections.`
        }
        confirmLabel="Delete section"
        destructive
        onConfirm={() => {
          if (sectionDelete) deleteOwnSection(sectionDelete.id)
        }}
        onClose={() => roster2.sectionDelete.set(null)}
      />
    </div>
  )
}
