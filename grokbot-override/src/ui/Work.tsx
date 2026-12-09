// A turn's work in the Bot Chat (core/turnWork.js): the one "Worked for" row
// a turn's tool steps fold into, the helper cards for delegated work and
// bot-to-bot messages, and the cards for files the turn wrote.

import * as React from 'react'

import { helperStateLabel, helperTime, workFoldLabel } from '../core/turnWork.js'
import { app, metaFor, toggleWorkFold } from './app'
import { BotAvatar } from './Avatar'
import { IconChevron, IconSpark } from './icons'
import { RiskChip } from './Tools'
import { FileCards, MediaStrip } from './Media'
import { displayName, rowKey } from '../core/roster.js'

/** "Worked for 2m 14s · 6 steps": a button that opens the turn's work rows in
 *  place (they render right below it, Chat.tsx), and closes them again. */
export function WorkFoldRow({ item }: { item: any }) {
  const label = workFoldLabel({ steps: item.steps, workedMs: item.workedMs, running: item.running })
  return (
    <div className="gbo-work-fold">
      <button type="button" className={`gbo-work-fold-btn${item.open ? ' is-open' : ''}`} aria-expanded={Boolean(item.open)} onClick={() => toggleWorkFold(item.foldKey)}>
        <span className={item.running ? 'gbo-shimmer' : undefined}>{label}</span>
        <IconChevron />
      </button>
      <RiskChip count={Number(item.warnings) || 0} />
    </div>
  )
}

/** Seconds that tick while `on`. */
function useNow(on: boolean): number {
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => {
    if (!on) return undefined
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [on])
  return now
}

/** The roster row of the bot a message went to: same gateway first. */
function peerRow(name: string, bot: any) {
  const rows = app.roster.get()?.rows || []
  const connectionId = String(bot?.connectionId || '')
  return rows.find((row: any) => String(row?.name || '') === name && String(row?.connectionId || '') === connectionId) || rows.find((row: any) => String(row?.name || '') === name) || null
}

/** One delegated child or one message to another bot: who, what, how it
 *  is going, Stop while Hermes can stop it, and the answer behind a fold. */
export function HelperCard({ item, bot, controller }: { item: any; bot: any; controller?: any }) {
  const working = item.state === 'working'
  const now = useNow(working && Boolean(item.startedAt))
  const [stopping, setStopping] = React.useState(false)
  const [stopFailed, setStopFailed] = React.useState(false)
  React.useEffect(() => {
    if (!working) setStopping(false)
  }, [working])
  const time = helperTime(item, now)
  const peer = item.source === 'bot' ? peerRow(String(item.bot || ''), bot) : null
  const name = peer ? displayName(peer, metaFor(peer)) : String(item.name || '')
  const stop = () => {
    if (!item.stopId || stopping || !controller?.stopHelper) return
    setStopping(true)
    setStopFailed(false)
    void Promise.resolve(controller.stopHelper(item.stopId)).then(found => {
      if (!found) {
        setStopping(false)
        setStopFailed(true)
      }
    })
  }
  return (
    <div className={`gbo-helper is-${item.state}`} role="group" aria-label={`${item.source === 'bot' ? 'Message to' : 'Helper:'} ${name}`}>
      <div className="gbo-helper-head">
        <span className="gbo-helper-avatar" aria-hidden="true">
          {peer ? <BotAvatar shapeKey={rowKey(peer)} name={peer.name} meta={metaFor(peer)} size={24} working={working} /> : item.source === 'bot' ? <BotAvatar name={String(item.bot || '?')} meta={null} size={24} working={working} /> : <IconSpark />}
        </span>
        <span className="gbo-helper-titles">
          <span className="gbo-helper-name">{item.source === 'bot' ? `Message to ${name}` : name}</span>
          <span className="gbo-helper-task" title={item.task}>
            {item.task}
          </span>
        </span>
        <span className="gbo-helper-status" role="status">
          <span className="gbo-helper-dot" aria-hidden="true" />
          <span className={working ? 'gbo-shimmer' : undefined}>{stopping ? 'Stopping…' : helperStateLabel(item.state, item.source)}</span>
          {time ? <span className="gbo-helper-time">{time}</span> : null}
        </span>
        {working && item.stopId ? (
          <button type="button" className="gbo-pill-btn gbo-helper-stop" disabled={stopping} onClick={stop}>
            Stop
          </button>
        ) : null}
      </div>
      {stopFailed ? <div className="gbo-card-error gbo-helper-error">Hermes could not stop it; it may have just finished.</div> : null}
      {item.answer ? (
        <details className="gbo-helper-detail">
          <summary>
            <IconChevron />
            {item.source === 'bot' ? 'Reply' : 'Answer'}
          </summary>
          <div className="gbo-helper-answer">{item.answer}</div>
        </details>
      ) : null}
    </div>
  )
}

/** The files a finished turn wrote, as the same cards a `MEDIA:` line gets. */
export function TurnFiles({ item, bot }: { item: any; bot: any }) {
  const files = item.files.filter((file: any) => file.kind === 'file')
  const media = item.files.filter((file: any) => file.kind !== 'file')
  return (
    <div className="gbo-msg is-bot gbo-turn-files" role="group" aria-label="Files from this reply">
      <MediaStrip bot={bot} media={media} />
      <FileCards bot={bot} files={files} />
    </div>
  )
}
