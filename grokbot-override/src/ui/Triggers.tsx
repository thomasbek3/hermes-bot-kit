// Triggers (batch 43 item 8): the bot's webhook routes in its profile panel,
// over its own connection (core/triggers.js, ui/insightActions.ts). List
// (name, source, what it runs, on/off, when it was made), create with the
// fields stock's Webhooks screen offers, on/off, delete with a confirm, Copy
// URL. The signing secret is shown once, right after create, with Copy; it is
// held only in this component's state and never stored or logged.

import * as React from 'react'

import { DELIVER_LABELS, DELIVER_OPTIONS, emptyTriggerForm, SIGNATURE_LABELS, SIGNATURE_OPTIONS, triggerFormProblem } from '../core/triggers.js'
import { restDetail } from '../core/insight.js'
import { rowKey } from '../core/roster.js'
import { IconCopy, IconPlus } from './icons'
import { IconBolt, IconTrash } from './iconsRoster'
import { InsightSection, keyedByBot, ReloadButton, SectionStatus, useOwner, useSectionOpen } from './InsightSection'
import { createTrigger, deleteTrigger, insight, loadTriggers, sectionKey, setTriggerEnabled, turnOnWebhooks } from './insightActions'
import { Check, Confirm, Field, Select } from './kit'
import { copyText } from './MessageActions'
import { useStore } from './store'

const MANAGE_IN_HERMES = 'This bot’s Hermes has no webhooks API here. Manage in Hermes → Webhooks.'

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = React.useState(false)
  return (
    <button
      type="button"
      className="icon-btn icon-btn--plain gbo-copy-btn"
      title={done ? 'Copied' : label}
      aria-label={label}
      onClick={() => void copyText(text).then(ok => setDone(ok))}
    >
      <IconCopy />
    </button>
  )
}

type Made = { secret: string; url: string; name: string; owner: string }

function CreateForm({ bot, routes, onCreated, onCancel }: { bot: any; routes: any[]; onCreated: (made: Made) => void; onCancel: () => void }) {
  const owner = useOwner(bot)
  const [form, setForm] = React.useState(emptyTriggerForm)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const set = (patch: any) => setForm((f: any) => ({ ...f, ...patch }))
  const submit = async () => {
    const problem = triggerFormProblem(form, routes)
    if (problem) return setError(problem)
    setBusy(true)
    setError('')
    try {
      const made = await createTrigger(bot, form)
      // The secret belongs to the bot it was made for: never shown under another.
      if (owner.isCurrent()) onCreated({ ...made, owner: owner.key })
    } catch (err: any) {
      if (owner.isCurrent()) setError(err?.code === 'GBO_TRIGGER_EXISTS' ? String(err.message) : `Failed to create: ${restDetail(err)}`)
    } finally {
      if (owner.isCurrent()) setBusy(false)
    }
  }
  return (
    <form
      className="gbo-insight-form"
      onSubmit={event => {
        event.preventDefault()
        void submit()
      }}
    >
      <Field label="Name">
        <input className="gbo-input" value={form.name} placeholder="e.g. github-push" onChange={e => set({ name: e.target.value })} />
      </Field>
      <Field label="Prompt">
        <textarea className="gbo-textarea" value={form.prompt} placeholder="Instructions for the agent when this webhook fires (optional)" onChange={e => set({ prompt: e.target.value })} />
      </Field>
      <Field label="Description">
        <input className="gbo-input" value={form.description} placeholder="What this webhook does (optional)" onChange={e => set({ description: e.target.value })} />
      </Field>
      <Field label="Events">
        <input className="gbo-input" value={form.events} placeholder="comma-separated, leave empty for all" onChange={e => set({ events: e.target.value })} />
      </Field>
      <Field label="Skills">
        <input className="gbo-input" value={form.skills} placeholder="comma-separated skill names (optional)" onChange={e => set({ skills: e.target.value })} />
      </Field>
      <Field label="Deliver to">
        <Select label="Deliver to" value={form.deliver} options={DELIVER_OPTIONS.map(o => [o, (DELIVER_LABELS as any)[o]] as [string, string])} onChange={deliver => set({ deliver })} />
      </Field>
      <Check checked={form.deliverOnly} onChange={deliverOnly => set({ deliverOnly })}>
        Deliver payload only
      </Check>
      <Field label="Signature" hint="The only signature scheme this route accepts. GitHub, GitLab and Linear deliveries need their own pin.">
        <Select label="Signature" value={form.signature} options={SIGNATURE_OPTIONS.map(o => [o, (SIGNATURE_LABELS as any)[o]] as [string, string])} onChange={signature => set({ signature })} />
      </Field>
      {error ? <div className="gbo-form-error">{error}</div> : null}
      <div className="gbo-insight-form-actions">
        <button type="button" className="gbo-btn is-ghost is-small" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="gbo-btn is-primary is-small" disabled={busy}>
          {busy ? 'Creating…' : 'Create'}
        </button>
      </div>
    </form>
  )
}

/** Keyed by the bot (keyedByBot): nothing of one bot's (a form, a confirm,
 *  a just-made secret) survives a switch to another. */
export const TriggersSection = keyedByBot(TriggersBody)

function TriggersBody({ bot }: { bot: any }) {
  const owner = useOwner(bot)
  const key = rowKey(bot)
  const state = useStore(insight)[sectionKey('triggers', bot)]
  const [open, toggle] = useSectionOpen('triggers')
  const [creating, setCreating] = React.useState(false)
  const [made, setMade] = React.useState<null | Made>(null)
  const [removing, setRemoving] = React.useState<null | { name: string; owner: string }>(null)
  const [turningOn, setTurningOn] = React.useState(false)
  const [error, setError] = React.useState('')
  React.useEffect(() => {
    // A different bot: nothing of the last one's (its secret included) stays.
    setCreating(false)
    setMade(null)
    setRemoving(null)
    setError('')
    void loadTriggers(bot)
  }, [key])
  const data = state?.data
  const routes: any[] = data?.routes || []
  const count = state?.status === 'error' ? null : data ? routes.length : null
  const shownSecret = made && made.owner === key ? made : null
  const confirming = removing && removing.owner === key ? removing : null
  return (
    <InsightSection
      id="triggers"
      title="Triggers"
      count={count}
      open={open}
      onToggle={toggle}
      actions={
        <>
          {data?.platformOn ? (
            <button type="button" className="icon-btn icon-btn--plain" title="New trigger" aria-label="New trigger" onClick={() => setCreating(true)}>
              <IconPlus />
            </button>
          ) : null}
          <ReloadButton label="Reload triggers" onClick={() => void loadTriggers(bot)} />
        </>
      }
    >
      <SectionStatus state={state} missing={MANAGE_IN_HERMES} />
      {shownSecret ? (
        <div className="gbo-insight-secret" role="status">
          <div className="gbo-insight-secret-title">“{shownSecret.name}” is ready. Copy its signing secret now: it is shown only once.</div>
          <div className="gbo-insight-kv">
            <span className="gbo-insight-k">Secret</span>
            <code className="gbo-insight-v">{shownSecret.secret}</code>
            <CopyButton text={shownSecret.secret} label="Copy secret" />
          </div>
          {shownSecret.url ? (
            <div className="gbo-insight-kv">
              <span className="gbo-insight-k">URL</span>
              <code className="gbo-insight-v">{shownSecret.url}</code>
              <CopyButton text={shownSecret.url} label="Copy URL" />
            </div>
          ) : null}
          <button type="button" className="gbo-btn is-small" onClick={() => setMade(null)}>
            Done
          </button>
        </div>
      ) : null}
      {data && !data.platformOn ? (
        <div className="gbo-insight-needs">
          <span>Webhooks are off for this bot. Turning them on changes its config only; the receiver starts the next time this bot’s gateway starts.</span>
          <button
            type="button"
            className="gbo-btn is-small"
            disabled={turningOn}
            onClick={() => {
              setTurningOn(true)
              setError('')
              turnOnWebhooks(bot)
                .catch((err: any) => owner.isCurrent() && setError(`Could not turn webhooks on: ${restDetail(err)}`))
                .finally(() => owner.isCurrent() && setTurningOn(false))
            }}
          >
            {turningOn ? 'Turning on…' : 'Turn on'}
          </button>
        </div>
      ) : null}
      {state?.note ? <div className="gbo-insight-note">{state.note}</div> : null}
      {error ? <div className="gbo-form-error">{error}</div> : null}
      {creating && data?.platformOn ? (
        <CreateForm
          bot={bot}
          routes={routes}
          onCancel={() => setCreating(false)}
          onCreated={result => {
            setCreating(false)
            setMade(result)
          }}
        />
      ) : null}
      {data && data.platformOn && !routes.length && !creating ? <div className="panel-empty gbo-panel-empty">No triggers yet.</div> : null}
      {routes.map(route => (
        <div key={route.name} className="panel-row gbo-insight-row gbo-trigger" title={route.description || route.name}>
          <span className="panel-row__icon">
            <IconBolt />
          </span>
          <span className="panel-row__text">
            <span className="panel-row__title">{route.name}</span>
            <span className="panel-row__sub">{route.source}</span>
            <span className="panel-row__sub" title={route.runs}>
              {route.runs}
            </span>
            {route.made ? <span className="panel-row__meta">{route.made}</span> : null}
          </span>
          <span className="gbo-job-actions">
            {route.url ? <CopyButton text={route.url} label={`Copy ${route.name}’s URL`} /> : null}
            <button type="button" className="icon-btn icon-btn--plain" title="Delete" aria-label={`Delete ${route.name}`} onClick={() => setRemoving({ name: route.name, owner: key })}>
              <IconTrash />
            </button>
          </span>
          <button
            type="button"
            role="switch"
            className={`toggle gbo-switch${route.enabled ? ' is-on' : ''}`}
            aria-checked={route.enabled}
            aria-label={`${route.enabled ? 'Turn off' : 'Turn on'} ${route.name}`}
            onClick={() => void setTriggerEnabled(bot, route.name, !route.enabled).catch((err: any) => owner.isCurrent() && setError(`Could not turn ${route.name} ${route.enabled ? 'off' : 'on'}: ${restDetail(err)}`))}
          >
            <span className="toggle__knob" />
          </button>
        </div>
      ))}
      <Confirm
        open={Boolean(confirming)}
        title={`Delete the trigger “${confirming?.name || ''}”?`}
        description="Anything that still calls its URL will get an error. This can’t be undone."
        confirmLabel="Delete"
        destructive
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          // Asked about this bot's route: never sent to another bot.
          if (!confirming || confirming.owner !== key || !owner.isCurrent()) return
          try {
            await deleteTrigger(bot, confirming.name)
          } catch (err: any) {
            throw new Error(restDetail(err))
          }
        }}
      />
    </InsightSection>
  )
}
