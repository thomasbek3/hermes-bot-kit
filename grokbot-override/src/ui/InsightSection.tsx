// The collapsible shell the profile panel's per-bot sections share (batch
// 43: Triggers, Permissions, Memory): a label row with a count that opens
// the section in place, detail only on expand (restraint: the panel stays a
// list of short headings). The same section-label / panel-card look as
// Scheduled and Slack.

import * as React from 'react'

import { reachLine } from '../core/insight.js'
import { IconChevronDown } from './icons'
import { IconRefresh } from './iconsRoster'

export function InsightSection({
  id,
  title,
  count,
  actions,
  open,
  onToggle,
  children
}: {
  id: string
  title: string
  count?: null | number | string
  actions?: React.ReactNode
  open: boolean
  onToggle: () => void
  children: React.ReactNode
}) {
  const bodyId = `gbo-insight-${id}`
  return (
    <section className={`gbo-panel-section gbo-insight is-${id}${open ? ' is-open' : ''}`}>
      <div className="section-label section-label--row gbo-panel-label gbo-insight-label">
        <button type="button" className="gbo-insight-toggle" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
          <span>{title}</span>
          {count !== null && count !== undefined && count !== '' ? <span className="gbo-insight-count">{count}</span> : null}
          <IconChevronDown />
        </button>
        {open && actions ? <span className="gbo-label-actions">{actions}</span> : null}
      </div>
      {open ? (
        <div className="panel-card gbo-panel-box gbo-insight-body" id={bodyId}>
          {children}
        </div>
      ) : null}
    </section>
  )
}

export function ReloadButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="icon-btn icon-btn--plain" title="Reload" aria-label={label} onClick={onClick}>
      <IconRefresh />
    </button>
  )
}

/** The body's first lines for a section that is not ready: loading, can't
 *  reach this bot, or the API is missing (then `missing` is shown). */
export function SectionStatus({ state, missing }: { state: any; missing: React.ReactNode }) {
  if (!state || (state.status === 'loading' && state.data === undefined)) return <div className="panel-empty gbo-panel-empty">Loading…</div>
  if (state.status !== 'error') return null
  if (state.kind === 'missing') return <div className="panel-empty gbo-panel-empty gbo-insight-missing">{missing}</div>
  return (
    <div className="panel-empty gbo-panel-empty gbo-insight-unreachable" role="status" title={state.detail || undefined}>
      {reachLine(state.kind, state.detail)}
    </div>
  )
}

/** Open/closed per section, remembered for the app session. */
const opened = new Set<string>()
export function useSectionOpen(id: string): [boolean, () => void] {
  const [open, setOpen] = React.useState(() => opened.has(id))
  const toggle = () =>
    setOpen(value => {
      if (value) opened.delete(id)
      else opened.add(id)
      return !value
    })
  return [open, toggle]
}

/** Open or close a section ahead of render (tests, previews). */
export function setSectionOpen(id: string, open: boolean) {
  if (open) opened.add(id)
  else opened.delete(id)
}
