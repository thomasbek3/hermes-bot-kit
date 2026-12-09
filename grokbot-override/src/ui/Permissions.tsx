// Permissions (batch 43 item 10): "Allowed without asking" and "Always
// blocked" for one bot, in plain English (core/permissions.js), with add
// (Hermes's own dry-run verdict as a preview) and remove, written to that
// bot's own config. The Manual / Smart / Off control stays where it is
// (Profile.tsx ApprovalCard), right above this section.

import * as React from 'react'

import { allowLabel, denyLabel, entryProblem, entryTooltip } from '../core/permissions.js'
import { restDetail } from '../core/insight.js'
import { rowKey } from '../core/roster.js'
import { IconPlus, IconX } from './icons'
import { InsightSection, ReloadButton, SectionStatus, useSectionOpen } from './InsightSection'
import { changePermission, insight, loadPermissions, previewPermission, sectionKey } from './insightActions'
import { useStore } from './store'

const MANAGE_IN_HERMES = 'This bot’s Hermes has no config API here. Manage in Hermes → Settings → Safety.'

type Kind = 'allow' | 'deny'

const COPY: Record<Kind, { title: string; empty: string; hint: string; placeholder: string; label: (e: string) => string }> = {
  allow: {
    title: 'Allowed without asking',
    empty: 'Nothing yet. An “Always” answer to an approval adds one here.',
    hint: 'Only matters in Manual or Smart mode.',
    placeholder: 'e.g. npm install or podman *',
    label: allowLabel
  },
  deny: {
    title: 'Always blocked',
    empty: 'Nothing is blocked beyond Hermes’s own safety rules.',
    hint: 'Blocked in every mode, even Off.',
    placeholder: 'e.g. git push --force*',
    label: denyLabel
  }
}

/** One permission change at a time for the section (insightActions also
 *  queues them per bot): every add/remove control waits while one runs. */
type Track = <T>(work: () => Promise<T>) => Promise<T>

function AddRow({ bot, kind, list, pending, track, onDone }: { bot: any; kind: Kind; list: string[]; pending: boolean; track: Track; onDone: () => void }) {
  const [text, setText] = React.useState('')
  const [preview, setPreview] = React.useState('')
  const [checking, setChecking] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const trimmed = text.trim()
  const label = trimmed ? COPY[kind].label(trimmed) : ''
  return (
    <form
      className="gbo-insight-form gbo-perm-add"
      onSubmit={event => {
        event.preventDefault()
        const problem = entryProblem(list, trimmed)
        if (problem) return setError(problem)
        if (pending) return
        setBusy(true)
        setError('')
        track(() => changePermission(bot, kind, 'add', trimmed))
          .then(onDone)
          .catch((err: any) => setError(restDetail(err)))
          .finally(() => setBusy(false))
      }}
    >
      <input
        className="gbo-input"
        aria-label={`Add to ${COPY[kind].title}`}
        value={text}
        placeholder={COPY[kind].placeholder}
        onChange={event => {
          setText(event.target.value)
          setPreview('')
          setError('')
        }}
      />
      {label ? <div className="gbo-perm-preview">Shows as: {label}</div> : null}
      {preview ? <div className="gbo-perm-preview is-hermes">{preview}</div> : null}
      {error ? <div className="gbo-form-error">{error}</div> : null}
      <div className="gbo-insight-form-actions">
        <button
          type="button"
          className="gbo-btn is-ghost is-small"
          disabled={!trimmed || checking}
          title="Ask Hermes what it does with this command today (a dry run: nothing runs or is saved)"
          onClick={() => {
            setChecking(true)
            void previewPermission(bot, trimmed)
              .then(line => setPreview(line || 'Hermes could not say for this bot.'))
              .finally(() => setChecking(false))
          }}
        >
          {checking ? 'Checking…' : 'Check'}
        </button>
        <button type="button" className="gbo-btn is-ghost is-small" disabled={busy} onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="gbo-btn is-primary is-small" disabled={busy || pending || !trimmed}>
          {busy ? 'Adding…' : 'Add'}
        </button>
      </div>
    </form>
  )
}

function ListBlock({ bot, kind, list, pending, track }: { bot: any; kind: Kind; list: null | string[]; pending: boolean; track: Track }) {
  const [adding, setAdding] = React.useState(false)
  const [error, setError] = React.useState('')
  const [removing, setRemoving] = React.useState<null | string>(null)
  const copy = COPY[kind]
  return (
    <div className={`gbo-perm-list is-${kind}`} role="group" aria-label={copy.title}>
      <div className="gbo-perm-head">
        <span className="gbo-perm-title">{copy.title}</span>
        {list !== null && !adding ? (
          <button type="button" className="icon-btn icon-btn--plain" title={`Add to ${copy.title}`} aria-label={`Add to ${copy.title}`} onClick={() => setAdding(true)}>
            <IconPlus />
          </button>
        ) : null}
      </div>
      <div className="gbo-perm-hint">{copy.hint}</div>
      {list === null ? <div className="panel-empty gbo-panel-empty">This list is not in a form the override can edit. Use Hermes → Settings → Safety.</div> : null}
      {list && !list.length && !adding ? <div className="panel-empty gbo-panel-empty">{copy.empty}</div> : null}
      {(list || []).map(entry => (
        <div key={entry} className="panel-row gbo-insight-row gbo-perm-row" title={entryTooltip(kind, entry)}>
          <span className="panel-row__text">
            <span className="panel-row__title gbo-perm-label">{copy.label(entry)}</span>
          </span>
          <span className="gbo-job-actions">
            <button
              type="button"
              className="icon-btn icon-btn--plain"
              title="Remove"
              aria-label={`Remove ${copy.label(entry)}`}
              disabled={pending || removing === entry}
              onClick={() => {
                if (pending) return
                setRemoving(entry)
                setError('')
                track(() => changePermission(bot, kind, 'remove', entry))
                  .catch((err: any) => setError(restDetail(err)))
                  .finally(() => setRemoving(null))
              }}
            >
              <IconX />
            </button>
          </span>
        </div>
      ))}
      {error ? <div className="gbo-form-error">{error}</div> : null}
      {adding && list !== null ? <AddRow bot={bot} kind={kind} list={list} pending={pending} track={track} onDone={() => setAdding(false)} /> : null}
    </div>
  )
}

export function PermissionsSection({ bot }: { bot: any }) {
  const key = rowKey(bot)
  const state = useStore(insight)[sectionKey('permissions', bot)]
  const [open, toggle] = useSectionOpen('permissions')
  const [pending, setPending] = React.useState(false)
  const track: Track = work => {
    setPending(true)
    return work().finally(() => setPending(false))
  }
  React.useEffect(() => {
    void loadPermissions(bot)
  }, [key])
  const data = state?.data
  const count = state?.status === 'error' || !data ? null : (data.allow?.length || 0) + (data.deny?.length || 0)
  return (
    <InsightSection id="permissions" title="Permissions" count={count} open={open} onToggle={toggle} actions={<ReloadButton label="Reload permissions" onClick={() => void loadPermissions(bot)} />}>
      <SectionStatus state={state} missing={MANAGE_IN_HERMES} />
      {data ? (
        <>
          <ListBlock key={`allow-${key}`} bot={bot} kind="allow" list={data.allow} pending={pending} track={track} />
          <ListBlock key={`deny-${key}`} bot={bot} kind="deny" list={data.deny} pending={pending} track={track} />
        </>
      ) : null}
      {state?.note ? <div className="gbo-insight-note">{state.note}</div> : null}
    </InsightSection>
  )
}
