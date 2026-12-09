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
import { draftOwnerKey, draftTexts } from '../core/drafts.js'
import { useStore } from './store'

const MANAGE_IN_HERMES = 'This bot’s Hermes has no memory API here. Manage it in Hermes → Agent settings → Memory.'

/** An open edit: kept by the section (not the row), keyed by the entry's
 *  stable key, so a reload — even one that moves or drops the entry — never
 *  throws away what the user typed (review round 2). */
type Draft = { key: string; source: string; text: string }

function EntryRow({
  bot,
  entry,
  isNew,
  onKeep,
  draft,
  onDraft
}: {
  bot: any
  entry: any
  isNew: boolean
  onKeep: () => void
  draft: null | string
  onDraft: (text: null | string) => void
}) {
  const owner = useOwner(bot)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const [forgetting, setForgetting] = React.useState(false)
  if (draft !== null) {
    return (
      <form
        className="gbo-insight-form gbo-memory-edit"
        onSubmit={event => {
          event.preventDefault()
          if (!draft.trim()) return setError('An entry can’t be empty. Use Forget instead.')
          setBusy(true)
          setError('')
          // `entry.id` is Hermes's id for this entry in the latest list.
          editMemoryEntry(bot, entry.id, draft.trim(), { onWritten: () => owner.isCurrent() && onDraft(null) })
            .catch((err: any) => owner.isCurrent() && setError(restDetail(err)))
            .finally(() => owner.isCurrent() && setBusy(false))
        }}
      >
        <textarea className="gbo-textarea" aria-label="Edit memory entry" value={draft} onChange={event => onDraft(event.target.value)} />
        {error ? <div className="gbo-form-error">{error}</div> : null}
        <div className="gbo-insight-form-actions">
          <button type="button" className="gbo-btn is-ghost is-small" disabled={busy} onClick={() => onDraft(null)}>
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
              .then(text => owner.isCurrent() && onDraft(text))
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

/** Hermes v1.0.0 has no request that adds a memory entry (the learning API
 *  only edits and deletes, agent/learning_mutations.py; `hermes memory` only
 *  configures providers), so "Save as new" hands the text to this bot's
 *  composer, unsent, for the bot's own memory tool to add when you send it. */
export const SAVE_AS_NEW_PREFIX = 'Please remember this: '
const ORPHAN_NOTE = 'This memory changed or was removed. Save your text as a new memory, or discard it.'

function OrphanDraft({ bot, draft, onDraft }: { bot: any; draft: Draft; onDraft: (text: null | string) => void }) {
  const [error, setError] = React.useState('')
  return (
    <form
      className="gbo-insight-form gbo-memory-edit is-orphan"
      onSubmit={event => {
        event.preventDefault()
        const text = draft.text.trim()
        if (!text) return setError('There’s nothing to save. Discard it instead.')
        draftTexts.recover(draftOwnerKey(bot), `${SAVE_AS_NEW_PREFIX}${text}`, 'From Memory: send this and the bot saves it as a new memory.')
        onDraft(null)
      }}
    >
      <div className="gbo-insight-note gbo-memory-orphan" role="status">
        {ORPHAN_NOTE}
      </div>
      <textarea className="gbo-textarea" aria-label="Your unsaved memory text" value={draft.text} onChange={event => onDraft(event.target.value)} />
      {error ? <div className="gbo-form-error">{error}</div> : null}
      <div className="gbo-insight-form-actions">
        <button type="button" className="gbo-btn is-ghost is-small" onClick={() => onDraft(null)}>
          Discard
        </button>
        <button type="submit" className="gbo-btn is-primary is-small" title="Puts “Please remember this: …” in this bot’s message box for you to send">
          Save as new…
        </button>
      </div>
    </form>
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
  // Open edits by the entry's stable key; one whose entry is gone stays,
  // shown as changed or removed, until saved as new or discarded.
  const [drafts, setDrafts] = React.useState<Record<string, Draft>>({})
  const setDraft = (entry: { key: string; source: string }) => (text: null | string) =>
    setDrafts(current => {
      const next = { ...current }
      if (text === null) delete next[entry.key]
      else next[entry.key] = { key: entry.key, source: entry.source, text }
      return next
    })
  const liveKeys = new Set(entries.map(e => e.key))
  const orphans = data ? Object.values(drafts).filter(d => !liveKeys.has(d.key)) : []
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
                {!list.length && !orphans.some(d => d.source === source) ? <div className="panel-empty gbo-panel-empty">Nothing yet.</div> : null}
                {list.map(entry => (
                  <EntryRow
                    key={entry.key}
                    bot={bot}
                    entry={entry}
                    isNew={shownNew.has(entry.fingerprint)}
                    onKeep={() => keep(entry.fingerprint)}
                    draft={drafts[entry.key] ? drafts[entry.key].text : null}
                    onDraft={setDraft(entry)}
                  />
                ))}
                {orphans
                  .filter(d => d.source === source)
                  .map(d => (
                    <OrphanDraft key={`orphan:${d.key}`} bot={bot} draft={d} onDraft={setDraft(d)} />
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
