// Memory (batch 43 item 6): what the bot keeps "about the work" and "about
// you" as plain sentences, marked NEW since you last opened this section,
// with Keep (✓), Edit and Forget per entry; the skills it learned with View
// and Archive. Everything over the bot's own connection, through Hermes's
// learning API (core/memory.js), so Hermes's memory lock and format hold.

import * as React from 'react'

import { ARCHIVE_SKILL_DESCRIPTION, newFingerprints, seenAfter, SOURCE_LABELS } from '../core/memory.js'
import { restDetail } from '../core/insight.js'
import { IconCheck, IconEdit, IconTrash } from './iconsRoster'
import { IconSpark } from './icons'
import { InsightSection, keyedByBot, ReloadButton, SectionStatus, useOwner, useSectionOpen } from './InsightSection'
import { deleteMemoryNode, editMemoryEntry, insight, loadMemory, memoryNodeText, memorySeen, sectionKey, setMemorySeen } from './insightActions'
import { Confirm } from './kit'
import { useStore } from './store'

const MANAGE_IN_HERMES = 'This bot’s Hermes has no memory API here. Manage it in Hermes → Agent settings → Memory.'

function EntryRow({ bot, entry, isNew, onKeep }: { bot: any; entry: any; isNew: boolean; onKeep: () => void }) {
  const owner = useOwner(bot)
  const [editing, setEditing] = React.useState<null | string>(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const [forgetting, setForgetting] = React.useState(false)
  if (editing !== null) {
    return (
      <form
        className="gbo-insight-form gbo-memory-edit"
        onSubmit={event => {
          event.preventDefault()
          if (!editing.trim()) return setError('An entry can’t be empty. Use Forget instead.')
          setBusy(true)
          setError('')
          editMemoryEntry(bot, entry.id, editing.trim())
            .then(() => owner.isCurrent() && setEditing(null))
            .catch((err: any) => owner.isCurrent() && setError(restDetail(err)))
            .finally(() => owner.isCurrent() && setBusy(false))
        }}
      >
        <textarea className="gbo-textarea" aria-label="Edit memory entry" value={editing} onChange={event => setEditing(event.target.value)} />
        {error ? <div className="gbo-form-error">{error}</div> : null}
        <div className="gbo-insight-form-actions">
          <button type="button" className="gbo-btn is-ghost is-small" disabled={busy} onClick={() => setEditing(null)}>
            Cancel
          </button>
          <button type="submit" className="gbo-btn is-primary is-small" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    )
  }
  return (
    <div className={`panel-row gbo-insight-row gbo-memory-row${isNew ? ' is-new' : ''}`}>
      <span className="panel-row__text">
        <span className="gbo-memory-text">
          {isNew ? <span className="gbo-memory-new">NEW</span> : null}
          {entry.text}
        </span>
        {error ? <span className="panel-row__sub gbo-job-error">{error}</span> : null}
      </span>
      <span className="gbo-job-actions">
        {isNew ? (
          <button type="button" className="icon-btn icon-btn--plain" title="Keep" aria-label="Keep (clear NEW)" onClick={onKeep}>
            <IconCheck />
          </button>
        ) : null}
        <button
          type="button"
          className="icon-btn icon-btn--plain"
          title="Edit"
          aria-label="Edit this entry"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            setError('')
            memoryNodeText(bot, entry.id)
              .then(text => owner.isCurrent() && setEditing(text))
              .catch((err: any) => owner.isCurrent() && setError(restDetail(err)))
              .finally(() => owner.isCurrent() && setBusy(false))
          }}
        >
          <IconEdit />
        </button>
        <button type="button" className="icon-btn icon-btn--plain" title="Forget" aria-label="Forget this entry" onClick={() => setForgetting(true)}>
          <IconTrash />
        </button>
      </span>
      <Confirm
        open={forgetting}
        title="Forget this?"
        description="The bot stops knowing it from its next message. This can’t be undone."
        confirmLabel="Forget"
        destructive
        onClose={() => setForgetting(false)}
        onConfirm={async () => {
          if (!owner.isCurrent()) return
          try {
            await deleteMemoryNode(bot, entry.id)
          } catch (err: any) {
            throw new Error(restDetail(err))
          }
        }}
      />
    </div>
  )
}

function SkillRow({ bot, skill }: { bot: any; skill: any }) {
  const owner = useOwner(bot)
  const [text, setText] = React.useState<null | string>(null)
  const [archiving, setArchiving] = React.useState(false)
  const [error, setError] = React.useState('')
  const how = skill.by === 'learn' ? 'Taught with /learn' : 'Learned on its own'
  const uses = skill.uses === 1 ? 'used once' : skill.uses ? `used ${skill.uses} times` : 'not used yet'
  return (
    <div className="gbo-memory-skill">
      <div className="panel-row gbo-insight-row">
        <span className="panel-row__icon">
          <IconSpark />
        </span>
        <span className="panel-row__text">
          <span className="panel-row__title">{skill.name}</span>
          <span className="panel-row__sub">
            {how} · {uses}
          </span>
          {error ? <span className="panel-row__sub gbo-job-error">{error}</span> : null}
        </span>
        <span className="gbo-job-actions">
          <button
            type="button"
            className="gbo-link-btn"
            onClick={() => {
              if (text !== null) return setText(null)
              setError('')
              memoryNodeText(bot, skill.id)
                .then(body => owner.isCurrent() && setText(body))
                .catch((err: any) => owner.isCurrent() && setError(restDetail(err)))
            }}
          >
            {text !== null ? 'Hide' : 'View'}
          </button>
          <button type="button" className="icon-btn icon-btn--plain" title="Archive" aria-label={`Archive ${skill.name}`} onClick={() => setArchiving(true)}>
            <IconTrash />
          </button>
        </span>
      </div>
      {text !== null ? <pre className="gbo-memory-skill-text">{text}</pre> : null}
      <Confirm
        open={archiving}
        title={`Archive the skill “${skill.name}”?`}
        description={ARCHIVE_SKILL_DESCRIPTION}
        confirmLabel="Archive"
        destructive
        onClose={() => setArchiving(false)}
        onConfirm={async () => {
          // Archive only ever goes to the bot the dialog was opened for.
          if (!owner.isCurrent()) return
          try {
            await deleteMemoryNode(bot, skill.id)
          } catch (err: any) {
            throw new Error(restDetail(err))
          }
        }}
      />
    </div>
  )
}

/** Keyed by the bot (keyedByBot): a viewer, an edit or a confirm opened
 *  for one bot never carries over to another (even with the same skill id). */
export const MemorySection = keyedByBot(MemoryBody)

function MemoryBody({ bot }: { bot: any }) {
  const state = useStore(insight)[sectionKey('memory', bot)]
  const [open, toggle] = useSectionOpen('memory')
  // NEW for this look (null while closed). Each opening starts a look: what
  // is not in the stored record is NEW, then the record moves on, so the next
  // look only marks what came after it. Each reload while open adds what it
  // newly brought (not in the record yet) to this look's marks.
  const [look, setLook] = React.useState<null | Set<string>>(null)
  const mounted = React.useRef(false)
  React.useEffect(() => {
    // Loaded once for the count; again on every opening, so a reopen shows
    // what the bot learned since.
    if (!mounted.current || open) void loadMemory(bot)
    mounted.current = true
    if (!open) setLook(null)
  }, [open])
  const data = state?.data
  const entries: any[] = data?.entries || []
  const skills: any[] = data?.skills || []
  const loaded = state?.status === 'ready' && Boolean(data)
  React.useEffect(() => {
    if (!open || !loaded) return
    const seen = memorySeen(bot)
    const added = newFingerprints(entries, seen)
    setLook(current => (current ? new Set([...current, ...added]) : added))
    setMemorySeen(bot, seenAfter(entries, seen || []))
  }, [open, loaded, data])
  const shownNew = look || newFingerprints(entries, memorySeen(bot))
  const newCount = entries.filter(e => shownNew.has(e.fingerprint)).length
  const count = !loaded ? null : newCount ? `${entries.length} · ${newCount} new` : entries.length
  const keep = (fingerprint: string) =>
    setLook(current => {
      const set = new Set(current || [])
      set.delete(fingerprint)
      return set
    })
  return (
    <InsightSection id="memory" title="Memory" count={count} open={open} onToggle={toggle} actions={<ReloadButton label="Reload memory" onClick={() => void loadMemory(bot)} />}>
      <SectionStatus state={state} missing={MANAGE_IN_HERMES} />
      {data?.provider ? <div className="gbo-insight-note">This bot uses {data.providerLabel || data.provider} for memory too; manage that there.</div> : null}
      {data
        ? (['memory', 'profile'] as const).map(source => {
            const list = entries.filter(e => e.source === source)
            return (
              <div key={source} className="gbo-perm-list gbo-memory-list" role="group" aria-label={(SOURCE_LABELS as any)[source]}>
                <div className="gbo-perm-head">
                  <span className="gbo-perm-title">{(SOURCE_LABELS as any)[source]}</span>
                </div>
                {!list.length ? <div className="panel-empty gbo-panel-empty">Nothing yet.</div> : null}
                {list.map(entry => (
                  <EntryRow key={entry.id} bot={bot} entry={entry} isNew={shownNew.has(entry.fingerprint)} onKeep={() => keep(entry.fingerprint)} />
                ))}
              </div>
            )
          })
        : null}
      {data && skills.length ? (
        <div className="gbo-perm-list gbo-memory-list" role="group" aria-label="Skills it learned">
          <div className="gbo-perm-head">
            <span className="gbo-perm-title">Skills it learned</span>
          </div>
          {skills.map(skill => (
            <SkillRow key={skill.id} bot={bot} skill={skill} />
          ))}
        </div>
      ) : null}
    </InsightSection>
  )
}
