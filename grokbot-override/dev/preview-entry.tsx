// Server-side render of the override UI with fixture data (render test and
// preview page). Not part of plugin.js.

import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { app } from '../src/ui/app'
import { ChatWorkspace } from '../src/ui/Chat'
import { DirectiveContext } from '../src/ui/Directives'
import { RosterPane } from '../src/ui/Roster'
import { CSS } from '../src/ui/styles'
import { rowKey } from '../src/core/roster.js'
import { overrideChromeCss } from '../src/core/stock.js'
import { CARDS_DEMO_FILES, CARDS_DEMO_ITEMS, CARD_ITEMS, CARD_MULTI_WAITING, CARD_SETTLED_ITEMS, CARD_WAITING, CHAT_ITEMS, DIRECTIVE_FILES, DIRECTIVE_ITEMS, LIVE_APPROVAL_FILES, LIVE_APPROVAL_ITEMS, LIVE_APPROVAL_SETTLED_FILES, LIVE_APPROVAL_SETTLED_ITEMS, LIVE_EMAIL_ITEMS, LIVE_TASK_FILES, LIVE_TASK_ITEMS, MD_ITEMS, NEW_ITEMS, NEW_ITEMS_FIRST_UNREAD, ROSTER, SHORT_ITEMS, SPACING_ITEMS, USER_ITEMS } from './fixtures'
import { BOT_SWATCHES } from '../src/core/colors.js'
import { ShapeFace } from '../src/ui/Avatar'
import { AVATAR_SHAPES, avatarShapeFor } from '../src/ui/avatarShapes'
import { roster2 } from '../src/ui/rosterStores'
import { primeBotModel } from '../src/ui/rosterActions'
import { primeModelOptions } from '../src/ui/ProfileConfig'
import { slack } from '../src/ui/slackActions'
import { SlackConnect } from '../src/ui/SlackConnect'
import { BotScreen, screenStore, screenThumbKey, screenThumbs } from '../src/ui/Screen'
import { ProfilePanel } from '../src/ui/Profile'
import { HelperCard, TurnFiles, WorkFoldRow } from '../src/ui/Work'
import { deflateSync } from 'node:zlib'
const avatarShapeForKey = (key: string) => avatarShapeFor(key).name

/** Demo scheduled jobs per fixture bot (one paused, for the off switch). */
const JOBS: Record<string, any[]> = {
  travel: [
    { job_id: 'j1', name: 'Trip price check', schedule: 'Every day around 9:30 AM', enabled: true },
    { job_id: 'j2', name: 'Weekend weather check', schedule: 'Every 2 hours', enabled: true },
    { job_id: 'j3', name: 'Packing list reminder', schedule: 'Every Friday', enabled: false, state: 'paused' }
  ],
  scholar: [
    { job_id: 'j4', name: 'Morning reading digest', schedule: 'Every day at 8:00 AM', enabled: true },
    { job_id: 'j5', name: 'New releases roundup', schedule: 'Every Monday', enabled: false, state: 'paused' }
  ],
  budget: [{ job_id: 'j6', name: 'Weekly budget summary', schedule: 'Every Sunday at 6:00 PM', enabled: true }],
  recipes: [
    { job_id: 'j7', name: 'Weekly meal plan', schedule: 'Every Sunday at 10:00 AM', enabled: true },
    { job_id: 'j8', name: 'Grocery list reminder', schedule: 'Every Saturday', enabled: true }
  ],
  sunny: [{ job_id: 'j9', name: 'Morning forecast', schedule: 'Every day at 7:00 AM', enabled: true }]
}

const PAGE_CSS = `
html, body { margin: 0; height: 100%; }
body { background: #0a0a0a; }
html:not(.dark) body { background: #fff; }
.preview { display: flex; height: 820px; width: 1360px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
.preview-side { width: 290px; flex: none; display: flex; border-right: 1px solid #8882; }
.dark .preview-side { border-right-color: #202020; }
.preview-main { flex: 1; min-width: 0; display: flex; }
/* Desktop-window frame: an empty titlebar band over both zones (the tab
   strip is hidden while the override is on) and a status-bar strip. */
.preview-window { display: flex; flex-direction: column; }
.preview-window > .preview { flex: 1; min-height: 0; height: auto; width: auto; }
.preview-window .preview-side, .preview-window .preview-main { flex-direction: column; }
.preview-window .preview-side > :last-child, .preview-window .preview-main > :last-child { flex: 1; min-height: 0; }
.preview-band { flex: none; }
.preview-side .preview-band { background: #f5f5f5; }
.preview-main .preview-band { background: #fdfcfc; }
.dark .preview-side .preview-band { background: #0e0e0e; }
.dark .preview-main .preview-band { background: #121212; }
.preview-status { flex: none; border-top: 1px solid #8882; background: #fff; }
.dark .preview-status { background: #0a0a0a; border-top-color: #202020; }
/* The live window: Hermes's fixed traffic lights over the sidebar's top row,
   and Hermes's own 8px sash at the sidebar | workspace seam (its hairline is
   what the override restyles). */
.preview-window { position: relative; }
.preview-lights { position: absolute; z-index: 80; display: flex; gap: 10px; }
.preview-lights i { width: 15.5px; height: 15.5px; border-radius: 999px; background: #dcdcdc; box-shadow: inset 0 0 0 .5px #0000001f; }
.preview-main { position: relative; }
.preview-sash { position: absolute; z-index: 20; inset: 0 auto 0 0; width: 8px; cursor: col-resize; }
.preview-sash > span { position: absolute; inset: 0 auto 0 1px; width: 1px; transform: translateX(-50%); opacity: .1; background: #888; }
`

/** A desktop-window frame for the preview, in CSS px. */
export interface Frame {
  width: number
  height: number
  side: number
  titlebar: number
  status: number
  /** Traffic lights (CSS px from the window's top-left), drawn as Hermes
   *  positions them. */
  lights?: { x: number; y: number }
}

export interface RenderOptions {
  theme?: 'dark' | 'light'
  phase?: 'ready' | 'no-chat' | 'error' | 'resolving'
  busy?: boolean
  items?: any[]
  selected?: boolean
  narrow?: boolean
  drawerOpen?: boolean
  waiting?: any
  stopError?: null | string
  frame?: Frame | null
  /** Which fixture bot is open (ROSTER index). */
  botIndex?: number
  /** A stylesheet the page links before the override's own CSS: the real
   *  Hermes renderer CSS, so the preview reproduces the live cascade. */
  hostCss?: string
  /** Show Thought and tool rows (the override's work-rows setting). */
  showWork?: boolean
  /** Bots pinned to the top, as ROSTER names. */
  pins?: string[]
  /** The open bot's Slack entry (GET /api/messaging/platforms), and whether
   *  its Suggested card was hidden. Absent: no Slack card. */
  slack?: { platform: any; hidden?: boolean; gateway?: any; served?: boolean }
  /** An open roster dialog for the open bot, e.g. {kind: 'slack', initial}. */
  dialog?: any
  /** Static fixture for the new Slack connection sheet. */
  connectPreview?: 'none' | 'connected'
  /** The profile panel (default open). */
  panelOpen?: boolean
  /** "Show earlier messages" at the top (default on for a ready chat). */
  hasMore?: boolean
  /** Live ::card / ::preview directives drawn from these workspace files. */
  directiveFiles?: Record<string, any> | null
  /** The sidebar footer's name (demo only; '' = the "You" fallback). */
  userName?: string
  /** The open chat's NEW line: the id of the first unread message. */
  newLine?: null | string
  /** Hermes Settings reachable through ctx.runAction (default yes). */
  settings?: boolean
  /** The roster's own sections: names, their ROSTER bot names, collapsed. */
  sections?: Array<{ name: string; bots?: string[]; collapsed?: boolean }>
}

export function render({
  theme = 'dark',
  phase = 'ready',
  busy = true,
  items = CHAT_ITEMS,
  selected = true,
  narrow = false,
  drawerOpen = false,
  waiting = null,
  stopError = null,
  frame = null,
  botIndex = 0,
  hostCss = '',
  showWork = false,
  pins = [],
  slack: slackOption,
  dialog = null,
  connectPreview,
  panelOpen = true,
  hasMore,
  directiveFiles = null,
  userName = '',
  newLine = null,
  settings = true,
  sections = []
}: RenderOptions = {}) {
  // A host with the app-action door, so the sidebar toggle and the footer's
  // settings button draw.
  if (!app.ctx) app.ctx = { runAction: () => ({ ok: true }) }
  app.ctx.listActions = () => (settings ? [{ id: 'view.toggleSidebar' }, { id: 'nav.settings' }] : [{ id: 'view.toggleSidebar' }])
  app.userName.set(userName)
  app.showWork.set(showWork)
  app.pinnedBots.set(pins.map(name => ROSTER.find(bot => bot.name === name)).filter(Boolean).map(bot => rowKey(bot)))
  app.narrow.set(narrow)
  app.drawerOpen.set(drawerOpen)
  app.roster.set({ rows: ROSTER, sources: [], origin: 'stock', error: null, updatedAt: Date.now(), localMeta: {} })
  const assign: Record<string, string> = {}
  app.sections.set({
    version: 1,
    sections: sections.map((section, i) => {
      const id = `demo-${i}`
      for (const name of section.bots || []) {
        const row = ROSTER.find(bot => bot.name === name)
        if (row) assign[rowKey(row)] = id
      }
      return { id, name: section.name, collapsed: Boolean(section.collapsed) }
    }),
    assign
  })
  const bot = ROSTER[botIndex] || ROSTER[0]
  slack.state.set(
    slackOption
      ? { key: rowKey(bot), loading: false, loaded: true, error: null, platform: slackOption.platform, gateway: slackOption.gateway ?? null, served: Boolean(slackOption.served) }
      : { key: '', loading: false, loaded: false, error: null, platform: null, gateway: null, served: false }
  )
  slack.hidden.set(slackOption?.hidden ? [rowKey(bot)] : [])
  roster2.dialog.set(dialog ? { ...dialog, bot } : null)
  // The panel's Model row and its picker: an invented demo model.
  primeBotModel(bot, { provider: 'example', model: 'demo-large' })
  primeModelOptions(bot, { providers: [{ slug: 'example', name: 'Example', models: ['demo-large', 'demo-small'], authenticated: true }] })
  roster2.newLine.set({ markers: newLine ? { [rowKey(bot)]: newLine } : {}, seen: {} })
  app.selectedKey.set(selected ? rowKey(bot) : '')
  app.panelOpen.set(panelOpen)
  app.chat.set(
    selected
      ? {
          bot,
          phase,
          error: phase === 'error' ? 'Could not check travel’s Bot Chat registry (socket closed)' : null,
          canonical: { id: 's-root' },
          storedId: 's-root',
          runtimeId: 'rt-1',
          hasMore: hasMore ?? phase === 'ready',
          loadingMore: false,
          attachError: null,
          stopError,
          chat: { items, busy, status: null, live: {}, waiting }
        }
      : null
  )
  // The open bot's scheduled jobs (demo routines), so its panel shows them.
  app.cron.set({
    key: rowKey(bot),
    loading: false,
    error: null,
    busy: {},
    jobs: JOBS[bot.name] || []
  })
  app.screen.set({ key: rowKey(bot), status: { running: false, supported: true } })
  const band = frame?.titlebar ? <div className="preview-band" style={{ height: frame.titlebar }} /> : null
  const panes = (
    <div className="preview">
      <div className="preview-side" style={frame ? { width: frame.side } : undefined}>
        {band}
        <RosterPane />
      </div>
      <div className="preview-main">
        {frame?.lights ? (
          <div className="preview-sash cursor-col-resize" role="separator" data-sash-overlap="trailing">
            <span />
          </div>
        ) : null}
        {band}
        {directiveFiles ? (
          <DirectiveContext.Provider value={{ bot, sessionId: 's-root', sendIntent: async () => ({ ok: true }), recent: new Set(), preload: directiveFiles, theme }}>
            <ChatWorkspace />
          </DirectiveContext.Provider>
        ) : (
          <ChatWorkspace />
        )}
      </div>
    </div>
  )
  const body = renderToStaticMarkup(
    frame ? (
      <div className="preview-window" style={{ width: frame.width, height: frame.height }}>
        {frame.lights ? (
          <div className="preview-lights" style={{ left: frame.lights.x, top: frame.lights.y }} aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
        ) : null}
        {panes}
        {frame.status ? <div className="preview-status" style={{ height: frame.status }} /> : null}
      </div>
    ) : (
      panes
    )
  )
  const connectSheet = connectPreview ? renderToStaticMarkup(<SlackConnect bot={bot} name={bot.display_name} initial={{workspaces: [{team_id:'T1', team_name:'Acme Team'}], status: {phase:connectPreview, mode:'http', team_name:'Acme Team'}}} onClose={() => {}} />) : ''
  const host = hostCss ? `<link rel="stylesheet" href="${hostCss}">` : ''
  // A live frame is the override switched on: its window-chrome style too.
  const chrome = frame?.lights ? `\n${overrideChromeCss()}` : ''
  return `<!doctype html><html class="${theme === 'dark' ? 'dark' : ''}"><head><meta charset="utf-8">${host}<style>${CSS}\n${PAGE_CSS}${chrome}</style></head><body>${body}${connectSheet}</body></html>`
}
export { CARDS_DEMO_FILES, CARDS_DEMO_ITEMS, CARD_ITEMS, CARD_MULTI_WAITING, CARD_SETTLED_ITEMS, CARD_WAITING, CSS, DIRECTIVE_FILES, DIRECTIVE_ITEMS, LIVE_APPROVAL_FILES, LIVE_APPROVAL_ITEMS, LIVE_APPROVAL_SETTLED_FILES, LIVE_APPROVAL_SETTLED_ITEMS, LIVE_EMAIL_ITEMS, LIVE_TASK_FILES, LIVE_TASK_ITEMS, MD_ITEMS, NEW_ITEMS, NEW_ITEMS_FIRST_UNREAD, SHORT_ITEMS, SPACING_ITEMS, USER_ITEMS }

// Test seams (review r2): the real app module and UI pieces, on the fake SDK.
export * as appApi from '../src/ui/app'
export * as fakeSdk from '@hermes/plugin-sdk'
export { Composer, ComposerNote } from '../src/ui/Composer'
export { ApprovalCard, ProfilePanel } from '../src/ui/Profile'
export { AssistantBody, STICK_PX, STREAM_RENDER_MS, UserMeta, useStreamText } from '../src/ui/Chat'
export { DirectiveBlock, DirectiveContext } from '../src/ui/Directives'
export { markdownRenders } from '@hermes/plugin-sdk'
export { BotProse, BotText } from '../src/ui/Media'
export * as sourceLinkUi from '../src/ui/SourceLink'
export * as newMarkerApi from '../src/core/newMarker.js'
export * as personApi from '../src/core/person.js'
export function renderElement(component: any, props: any) {
  return renderToStaticMarkup(React.createElement(component, props))
}

/** The turn-work blocks (core/turnWork.js) as the chat draws them. */
export function renderItems(items: any[]) {
  const bot = ROSTER[0]
  const controller = { stopHelper: async () => true }
  app.roster.set({ rows: ROSTER, sources: [], origin: 'stock', error: null, updatedAt: Date.now(), localMeta: {} })
  return renderToStaticMarkup(
    <>
      {items.map(item =>
        item.kind === 'work-fold' ? (
          <WorkFoldRow key={item.id} item={item} />
        ) : item.kind === 'helper' ? (
          <HelperCard key={item.id} item={item} bot={bot} controller={controller} />
        ) : (
          <TurnFiles key={item.id} item={item} bot={bot} />
        )
      )}
    </>
  )
}

// Test seams (roster-side parity): actions and their stores, on the fake SDK.
export * as rosterApi from '../src/ui/rosterActions'
export * as rosterStoresApi from '../src/ui/rosterStores'
// The model sheet (provider, model, effort, speed) and its shared catalogue.
export { ModelDialog } from '../src/ui/BotDialogs'
export { modelCatalogue } from '../src/ui/ProfileConfig'
export * as modelSheetApi from '../src/core/modelSheet.js'

/** Every avatar shape in every swatch colour, on the light and dark sidebar
 *  greys, as one page (the contact sheet). */
export function renderAvatarSheet() {
  const cell = 64
  const grid = (bg: string, fg: string) => (
    <div className={bg === '#0e0e0e' ? 'dark' : ''} style={{ background: bg, color: fg, padding: 16 }}>
      <div style={{ display: 'grid', gridTemplateColumns: `90px repeat(${BOT_SWATCHES.length}, ${cell}px)`, gap: 10, alignItems: 'center' }}>
        <span />
        {BOT_SWATCHES.map(swatch => (
          <span key={swatch.name} style={{ font: '12px -apple-system, sans-serif', textAlign: 'center' }}>{swatch.name}</span>
        ))}
        {AVATAR_SHAPES.map(shape => (
          <React.Fragment key={shape.name}>
            <span style={{ font: '12px -apple-system, sans-serif' }}>{shape.name}</span>
            {BOT_SWATCHES.map(swatch => {
              const key = findKeyFor(shape.name)
              return (
                <span key={swatch.name} className="gbo-avatar" style={{ width: 48, height: 48, margin: 8 }}>
                  <ShapeFace shapeKey={key} fill={swatch.fill} swatch={swatch.name} />
                </span>
              )
            })}
          </React.Fragment>
        ))}
      </div>
    </div>
  )
  const body = renderToStaticMarkup(
    <div style={{ display: 'flex', flexDirection: 'column', width: 'max-content' }}>
      {grid('#f5f5f5', '#1c1c1c')}
      {grid('#0e0e0e', '#f5f5f5')}
    </div>
  )
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}\nhtml,body{margin:0}</style></head><body>${body}</body></html>`
}

/** A route key that picks the named shape (for the contact sheet only). */
function findKeyFor(name: string): string {
  for (let i = 0; i < 10_000; i += 1) {
    const key = `sheet::${i}`
    if (avatarShapeForKey(key) === name) return key
  }
  return ''
}

/** The bot's computer in one state, framed like its workspace tab (the
 *  control pill under the desk image). The desk image itself is a stand-in
 *  drawn by this page's CSS (no screen stream in a static render). */
type ScreenPreviewState = 'watching' | 'in-control' | 'stale-hold' | 'not-running' | 'waking' | 'reconnecting' | 'gave-up' | 'not-installed' | 'no-screen'

/** The wake machine's state for each preview (core/screenWake.js). */
const PREVIEW_WAKE: Record<ScreenPreviewState, { mode: string; error: string | null; recovering: boolean }> = {
  watching: { mode: 'live', error: null, recovering: false },
  'in-control': { mode: 'live', error: null, recovering: false },
  'stale-hold': { mode: 'live', error: null, recovering: false },
  'not-running': { mode: 'paused', error: null, recovering: false },
  waking: { mode: 'waking', error: null, recovering: false },
  reconnecting: { mode: 'retrying', error: 'The screen stream was lost.', recovering: true },
  'gave-up': { mode: 'gave-up', error: 'this profile’s Bot Desktop is not running; call display.start first', recovering: true },
  // The centred cards (no stage, no pill): an install card, and a Hermes
  // with no Bot Screen.
  'not-installed': { mode: 'blocked', error: null, recovering: false },
  'no-screen': { mode: 'blocked', error: null, recovering: false }
}

export function renderScreenState(state: ScreenPreviewState, theme: 'light' | 'dark' = 'light') {
  const bot = ROSTER[0]
  const store = screenStore(bot)
  const viewer = { id: 'preview-viewer', hash: 'aaaaaaaaaaaa' }
  const running = state !== 'not-running' && state !== 'waking'
  const lease =
    state === 'in-control'
      ? { holder: 'human', viewer_hash: viewer.hash, epoch: 2, since: 0 }
      : state === 'stale-hold'
        ? { holder: 'human', viewer_hash: 'bbbbbbbbbbbb', epoch: 2, since: 0 }
        : { holder: 'agent', epoch: 1, since: 0 }
  store.setStatus({ supported: true, installed: state !== 'not-installed', running: running && state !== 'not-installed', missing: state === 'not-installed' ? ['xvfb'] : undefined, display: ':20', geometry: '1920x1200', profile_key: 'pk-travel', lease })
  store.setLease(lease)
  store.setViewer(viewer)
  if (state === 'no-screen') store.setUnavailable()
  const body = renderToStaticMarkup(
    <div className="preview-screen">
      <BotScreen bot={bot} initialWake={PREVIEW_WAKE[state]} onExit={() => undefined} />
    </div>
  )
  const page = `
html, body { margin: 0; }
body { background: ${theme === 'dark' ? '#0a0a0a' : '#ffffff'}; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
.preview-screen { width: 960px; height: 680px; display: flex; }
.preview-screen > .gbo-screen { flex: 1; }
/* A still: no fade or spin (a capture would catch frame 0). */
.preview-screen *, .preview-screen *::before { animation: none !important; transition: none !important; }
/* Stand-in desk image (preview only, live stream only): a grey wallpaper and a taskbar. */
.preview-screen .gbo-screen-stage:not(.is-asleep) .gbo-screen-canvas {
  background:
    linear-gradient(#1f2226, #1f2226) bottom / 100% 3.4% no-repeat,
    radial-gradient(120% 90% at 85% 75%, #555 0%, #6a6a6a 35%, transparent 70%),
    linear-gradient(120deg, #b8b8b8 0%, #a4a4a4 34%, #6b6b6b 36%, #7a7a7a 60%, #8d8d8d 100%);
}
`
  return `<!doctype html><html class="${theme === 'dark' ? 'dark' : ''}"><head><meta charset="utf-8"><style>${CSS}\n${page}</style></head><body>${body}</body></html>`
}

/** A made-up desk still (128x80 PNG: grey wallpaper, one light window, a
 *  dark taskbar) standing in for the viewer's own snapshot. */
export function sampleDeskStill(): string {
  const w = 128
  const h = 80
  const rows: number[] = []
  for (let y = 0; y < h; y += 1) {
    rows.push(0)
    for (let x = 0; x < w; x += 1) {
      let v = Math.round(150 - 0.5 * x + 0.35 * y)
      if (x >= 20 && x < 86 && y >= 12 && y < 58) v = y < 17 ? 214 : 238
      if (y >= h - 5) v = 34
      rows.push(v, v, Math.min(255, v + 4))
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc = (buf: Uint8Array) => {
    let c = 0xffffffff
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length)
    const view = new DataView(out.buffer)
    view.setUint32(0, data.length)
    out.set(new TextEncoder().encode(type), 4)
    out.set(data, 8)
    view.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)))
    return out
  }
  const ihdr = new Uint8Array(13)
  new DataView(ihdr.buffer).setUint32(0, w)
  new DataView(ihdr.buffer).setUint32(4, h)
  ihdr.set([8, 2, 0, 0, 0], 8)
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', new Uint8Array(deflateSync(Uint8Array.from(rows), { level: 9 }))), chunk('IEND', new Uint8Array())]
  return `data:image/png;base64,${Buffer.concat(parts).toString('base64')}`
}

/** The profile panel's Computer card in one state, light and dark side by
 *  side (the whole panel, as the reference shows it). */
export type ComputerCardState = 'awake' | 'awake-no-still' | 'asleep' | 'unavailable'
export function renderComputerCard(state: ComputerCardState, { hostCss = '' }: { hostCss?: string } = {}) {
  const bot = ROSTER[0]
  const status = state === 'unavailable' ? { error: true } : { supported: true, installed: true, running: state.startsWith('awake') }
  app.screen.set({ key: rowKey(bot), status })
  app.cron.set({ key: rowKey(bot), loading: false, error: null, busy: {}, jobs: JOBS[bot.name] || [] })
  primeBotModel(bot, { provider: 'example', model: 'demo-large' })
  // A still from an earlier viewing: shown only while awake.
  if (state !== 'awake-no-still') screenThumbs().put(screenThumbKey(bot), sampleDeskStill())
  else screenThumbs().reset(null)
  const column = (theme: 'light' | 'dark') => (
    <div className={theme === 'dark' ? 'dark preview-card-col' : 'preview-card-col'}>
      <div data-gbo-root="" className="gbo-ws">
        <div className="details gbo-panel-dock" style={{ width: 342 }}>
          <ProfilePanel bot={bot} onClose={() => undefined} />
        </div>
      </div>
    </div>
  )
  const body = renderToStaticMarkup(
    <div className="preview-card-pair">
      {column('light')}
      {column('dark')}
    </div>
  )
  const page = `
html, body { margin: 0; }
body { background: #808080; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
.preview-card-pair { display: flex; gap: 0; width: max-content; }
.preview-card-col { width: 342px; height: 980px; display: flex; }
.preview-card-col > .gbo-ws { flex: 1; }
.preview-card-col *, .preview-card-col *::before { animation: none !important; transition: none !important; }
`
  const host = hostCss ? `<link rel="stylesheet" href="${hostCss}">` : ''
  return `<!doctype html><html><head><meta charset="utf-8">${host}<style>${CSS}
${page}</style></head><body>${body}</body></html>`
}

export { screenThumbKey, screenThumbs }
export * as screenThumbApi from '../src/core/screenThumb.js'
export * as avatarShapesApi from '../src/ui/avatarShapes'
export * as Avatar from '../src/ui/Avatar'
export { refCss, REF_STYLES } from '../src/ui/styles-ref'
