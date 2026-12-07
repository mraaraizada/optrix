import { useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api, applySession, useAction, useResource } from './api'
import { dashboardDetail, dashboardSection, useDashboardFilters } from './dashboard-navigation'
import { DraftOptions } from './directory'
import { Icon } from './icons'
import { Avatar, Badge, ButtonLink, Empty, Events, Feedback, formatDate, PageHeading, Pager, readable, Resource, Status } from './ui'

const tabs = {
  all: 'Active drafts', draft: 'Unreviewed', reviewed: 'Reviewed', PENDING: 'Sending',
  CAPTURED: 'Captured', ACCEPTED: 'Accepted', DELIVERED: 'Delivered', FAILED: 'Failed', UNKNOWN: 'Unknown', archived: 'Archived',
}

function draftStatus(draft) {
  if (draft.archivedAt) return 'archived'
  const attempt = draft.attempts.find((item) => item.revision === draft.currentRevision)
  return attempt?.status || (draft.approvedRevision === draft.currentRevision ? 'reviewed' : 'draft')
}

export function DraftLibrary() {
  const [search, setSearch] = useDashboardFilters('drafts')
  const { search: dashboardSearch } = useLocation()
  const discover = { ...dashboardSection('discover'), search: dashboardSearch }
  const status = search.get('status') || 'all'
  const page = Number(search.get('page') || '1')
  const resource = useResource(`/drafts?${new URLSearchParams({ status, page: String(page) })}`)
  return <>
    <PageHeading title="Email drafts" description="Open, revise, and approve a message before running a self-test.">
      <ButtonLink primary to={discover}>Find a founder</ButtonLink>
    </PageHeading>
    <div className="filter-row"><label>Status<select value={status} onChange={(event) => setSearch({ status: event.target.value })}>
      {Object.entries(tabs).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label></div>
    <Resource resource={resource}>{({ items, page, pageCount }) => <>
      {items.length ? <section className="card section-card">
        <header className="section-head"><h3>Drafts</h3></header>
        <ul className="record-list draft-list" aria-label="Email drafts">
          {items.map((item) => <li key={item.id} className="record-row">
            <Link className="person" to={dashboardDetail('founder', item.founder.id, dashboardSearch)}><Avatar name={item.founder.name} /><span><strong>{item.founder.name}</strong><small>{item.founder.company.name}</small></span></Link>
            <Link className="text-link draft-subject" to={dashboardDetail('draft', item.id, dashboardSearch)}>{item.revisions[0]?.subject || 'Open draft'}<Icon name="arrow-up-right" size={13} /></Link>
            <Status value={draftStatus(item)} />
            <time className="table-date" dateTime={item.updatedAt}>{formatDate(item.updatedAt)}</time>
          </li>)}
        </ul>
      </section> : <Empty title="No drafts in this view" description="Select another status or create a draft from a founder profile."><ButtonLink to={discover}>Browse founders</ButtonLink></Empty>}
      <Pager page={page} pageCount={pageCount} onChange={(next) => setSearch({ status, page: String(next) })} />
    </>}</Resource>
  </>
}

export function Outreach() {
  const { search } = useLocation()
  const [filters, setFilters] = useDashboardFilters('outreach')
  const event = filters.get('event') || 'all'
  const requestedPage = filters.get('page') || '1'
  const resource = useResource(`/outreach/events?${new URLSearchParams({ event, page: requestedPage })}`)
  return <>
    <PageHeading title="Outreach" description="Review actual draft activity, self-test outcomes, and manual notes.">
      <ButtonLink to={{ ...dashboardSection('drafts'), search }}>Open email drafts</ButtonLink>
    </PageHeading>
    <div className="filter-row"><label>Event category<select value={event} onChange={(change) => setFilters({ event: change.target.value })}>
      <option value="all">All events</option><option value="drafts">Draft updates</option>
      <option value="tests">Self-test events</option><option value="notes">Manual notes</option>
    </select></label></div>
    <Resource resource={resource}>{({ items, page, pageCount }) => <>
      <section className="card section-card activity-card">
        <header className="section-head"><div><h3>Activity history</h3><p>Follow your draft revisions, test emails, and notes.</p></div></header>
        {items.length ? <Events items={items} /> : <p className="table-empty">No events in this view.</p>}
      </section>
      <Pager page={page} pageCount={pageCount} onChange={(next) => setFilters({ event, page: String(next) })} />
    </>}
    </Resource>
  </>
}

function Attempts({ draft, onReceipt, onCheck, busy }) {
  return <section className="card section-card">
    <header className="section-head"><div><h4>Self-test history</h4><p>Review the recorded transport outcome for each attempt.</p></div></header>
    {draft.attempts.length ? <ul className="evidence-list">
      {draft.attempts.map((attempt) => <li key={attempt.id}>
        <div><Status value={attempt.status} /><small>Revision {attempt.revision}</small></div>
        <p>{attempt.actualRecipient}</p><small>{formatDate(attempt.createdAt)} · {attempt.mode === 'resend' ? 'Resend' : attempt.mode === 'capture' ? 'Local SMTP' : 'SMTP'}</small>
        {attempt.deliveredAt && <p>Recipient server delivery confirmed {formatDate(attempt.deliveredAt)}</p>}
        {attempt.providerEvent && <p className="muted">Provider event {readable(attempt.providerEvent)}</p>}
        {attempt.mode === 'resend' && attempt.messageId && <button type="button" className="button" disabled={busy}
          onClick={() => onCheck(attempt.id)}>Check delivery status</button>}
        {attempt.receiptAt ? <p className="success-text">Receipt recorded {formatDate(attempt.receiptAt)}</p> :
          ['CAPTURED', 'ACCEPTED', 'DELIVERED'].includes(attempt.status) && <button type="button" className="button" disabled={busy}
            onClick={() => onReceipt(attempt.id)}>{attempt.status === 'CAPTURED' ? 'Confirm seen in capture inbox' : 'Confirm receipt'}</button>}
        {attempt.status === 'UNKNOWN' && <p className="muted">The transport outcome could not be confirmed.</p>}
        {attempt.status === 'FAILED' && <p className="muted">{attempt.errorCode === 'RESEND_CONFIGURATION'
          ? 'Resend rejected the credentials, sender, or recipient. Check the backend configuration.'
          : 'The provider rejected or could not deliver this message.'}</p>}
        {attempt.deliveryEvents?.length > 0 && <details className="revision">
          <summary>Delivery events</summary>
          <ul className="plain-list">{attempt.deliveryEvents.map((entry) => <li key={entry.id}>
            {entry.providerEvent ? readable(entry.providerEvent) : readable(entry.status)} · {formatDate(entry.observedAt)}
          </li>)}</ul>
        </details>}
      </li>)}
    </ul> : <p className="table-empty">This draft has no recorded self-tests.</p>}
  </section>
}

function EvidenceItems({ items }) {
  return <ul className="draft-evidence-list">{items.map((item) => <li key={item.id}>
    <p className="evidence-label">{readable(item.label)}</p><p>{item.value}</p>
    {item.url && <a className="text-link" href={item.url} target="_blank" rel="noreferrer">Read source <Icon name="external" size={13} /></a>}
  </li>)}</ul>
}

function DraftContext({ draft, panel }) {
  const { search } = useLocation()
  const founder = useResource(`/founders/${encodeURIComponent(draft.founder.id)}`)
  const used = draft.current.evidence.filter(({ id }) => draft.current.factIds.includes(id))
  const available = draft.current.evidence.filter(({ id }) => !draft.current.factIds.includes(id))
  const signals = Object.values(founder.data?.match.components || {}).flatMap((component) => component.matches.map(({ label }) => readable(label)))
  return <aside ref={panel} tabIndex={-1} className="card section-card draft-context" aria-labelledby="draft-context-title">
    <header className="section-head"><div><p className="eyebrow">Supporting context</p><h2 id="draft-context-title">About this introduction</h2></div></header>
    <div className="section-body stack">
      <Link className="person" to={dashboardDetail('founder', draft.founder.id, search)}>
        <Avatar name={draft.founder.name} /><span><strong>{draft.founder.name}</strong><small>{draft.founder.role} · {draft.founder.company.name}</small></span>
      </Link>
      {founder.data?.background && <p className="muted">{founder.data.background}</p>}
      {signals.length > 0 && <p className="context-signals"><strong>Current match signals</strong> {[...new Set(signals)].slice(0, 4).join(' · ')}</p>}
      {founder.waiting && <small role="status">Loading founder background…</small>}
      {founder.error && <button className="button quiet" onClick={founder.reload}>Retry founder background</button>}
      <h3>Evidence used in this revision</h3>
      {used.length ? <EvidenceItems items={used} /> : <p className="muted">This revision has no recorded personalisation facts.</p>}
      {available.length > 0 && <details className="revision"><summary>Other available evidence ({available.length})</summary><EvidenceItems items={available} /></details>}
    </div>
  </aside>
}

function DraftContent({ initial }) {
  const [draft, setDraft] = useState(initial)
  const [subject, setSubject] = useState(initial.current.subject)
  const [body, setBody] = useState(initial.current.body)
  const settings = useResource('/settings')
  const profile = useResource('/profile')
  const action = useAction()
  const note = useAction()
  const idempotency = useRef(null)
  const contextPanel = useRef(null)
  const dirty = subject !== draft.current.subject || body !== draft.current.body
  const reviewed = draft.approvedRevision === draft.currentRevision
  const currentAttempt = draft.attempts.find((item) => item.revision === draft.currentRevision)
  const bodyForRevision = { expectedRevision: draft.currentRevision }

  function adopt(next) {
    setDraft(next)
    setSubject(next.current.subject)
    setBody(next.current.body)
  }

  function mutate(path, method, payload, message) {
    return action.run(async () => adopt(await api(`/drafts/${draft.id}${path}`, { method, body: payload })), message)
  }

  function sendTest() {
    if (idempotency.current?.revision !== draft.currentRevision) {
      idempotency.current = { revision: draft.currentRevision, key: crypto.randomUUID() }
    }
    action.run(async () => {
      await api(`/drafts/${draft.id}/test`, { method: 'POST', body: { ...bodyForRevision, idempotencyKey: idempotency.current.key } })
      adopt(await api(`/drafts/${draft.id}`))
    })
  }

  function updateAttempt(id, operation, message) {
    action.run(async () => {
      await api(`/attempts/${id}/${operation}`, { method: 'POST' })
      const updated = await api(`/drafts/${draft.id}`)
      setDraft((previous) => ({ ...previous, attempts: updated.attempts }))
    }, message)
  }

  return <>
    <PageHeading title="Outreach draft" description={`For ${draft.founder.name} at ${draft.founder.company.name} · Revision ${draft.currentRevision}`}>
      <div className="actions"><Status value={draftStatus(draft)} />
        <button className="button quiet draft-context-jump" type="button" onClick={() => {
          contextPanel.current.focus({ preventScroll: true })
          contextPanel.current.scrollIntoView({ block: 'start' })
        }}>View draft context</button></div>
    </PageHeading>
    {profile.data && profile.data.version !== draft.current.profileVersion && <p className="notice">Your profile has changed. This revision keeps the evidence from profile version {draft.current.profileVersion}.</p>}
    <Feedback action={action} />
    <div className="profile-grid draft-workspace">
      <div className="stack draft-primary">
        <section className="card section-card draft-composer">
          <header className="section-head"><div><h2>Write and review</h2><p>Check each claim and save your changes before approving.</p></div>
            <Badge tone={draft.current.provider === 'gemini' ? 'lilac' : 'neutral'}>{draft.current.provider === 'gemini' ? 'Gemini-assisted' : draft.current.provider === 'template' ? 'Generated from your profile' : 'Edited by you'}</Badge></header>
          <form className="section-body stack" onSubmit={(event) => {
            event.preventDefault()
            mutate('', 'PATCH', { ...bodyForRevision, subject, body }, 'New revision saved. Review it before sending a self-test.')
          }}>
            <div className="composer-recipient"><span>Introduction for</span><strong>{draft.founder.name}</strong></div>
            <label>Subject<input required maxLength={150} value={subject} onChange={(event) => setSubject(event.target.value)} disabled={Boolean(draft.archivedAt)} /></label>
            <label>Message<textarea required maxLength={5000} rows={12} value={body} onChange={(event) => setBody(event.target.value)} disabled={Boolean(draft.archivedAt)} /></label>
            <details className="revision">
              <summary>Preview {dirty ? 'unsaved changes' : `revision ${draft.currentRevision}`}</summary>
              <strong>{subject}</strong><p className="message-preview">{body}</p>
            </details>
            <div className="actions">
              {!draft.archivedAt && <button className={`button${dirty ? ' primary' : ''}`} disabled={!dirty || action.waiting} type="submit">{action.waiting ? 'Working…' : 'Save revision'}</button>}
              {!draft.archivedAt && <button className={`button${!dirty && !reviewed ? ' primary' : ''}`} type="button" disabled={dirty || action.waiting || reviewed}
                onClick={() => mutate('/approve', 'POST', bodyForRevision, `Revision ${draft.currentRevision} approved.`)}>{reviewed ? 'Revision approved' : 'Approve this revision'}</button>}
              <button className="button quiet" type="button" disabled={dirty || action.waiting}
                onClick={() => mutate(draft.archivedAt ? '/restore' : '/archive', 'POST', {}, draft.archivedAt ? 'Draft restored.' : 'Draft archived.')}>{draft.archivedAt ? 'Restore draft' : 'Archive draft'}</button>
            </div>
          </form>
        </section>
        <section className="card section-card self-test-panel">
          <header className="section-head"><div><h2>Send a test to yourself</h2><p>Test delivery uses your authorised account address.</p></div><Icon name="mail" /></header>
          <div className="section-body stack">
            {settings.waiting ? <p role="status">Checking test availability…</p> :
              settings.error ? <><p>{settings.error.message}</p><button className="button" type="button" onClick={settings.reload}>Retry test settings</button></> :
                settings.data.canTest ? <p className="composer-recipient"><span>Test recipient</span><strong>{settings.data.email}</strong></p> :
                  <p className="muted">{settings.data.emailIssue || 'This account has no authorised test address.'}</p>}
            <button className={`button${reviewed && !dirty ? ' primary' : ''}`} type="button" disabled={!settings.data?.canTest || !reviewed || dirty || action.waiting || Boolean(currentAttempt) || Boolean(draft.archivedAt)}
              onClick={sendTest}>{action.waiting ? 'Working…' : currentAttempt ? 'Self-test already recorded' : 'Send self-test'}</button>
            {(!reviewed || dirty) && <small>Save and approve this revision to enable test delivery.</small>}
          </div>
        </section>
        <Attempts draft={draft} busy={action.waiting}
          onReceipt={(id) => updateAttempt(id, 'receipt', 'Receipt recorded.')}
          onCheck={(id) => updateAttempt(id, 'status', 'Delivery status checked.')} />
        {!draft.archivedAt && <details className="card section-card draft-more">
          <summary>Generate a new version</summary>
          <form className="section-body stack" key={draft.currentRevision} onSubmit={(event) => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            mutate('/refine', 'POST', { ...bodyForRevision, tone: form.get('tone'), goal: form.get('goal'), consent: form.has('consent') }, 'New revision generated.')
          }}><DraftOptions defaults={draft.current} aiEnabled={settings.data?.geminiEnabled} />
            <button className="button" type="submit" disabled={dirty || action.waiting}>Generate new revision</button></form>
        </details>}
        <details className="card section-card draft-more">
          <summary>Revision history ({draft.revisions.length})</summary>
          <div className="section-body stack">{draft.revisions.map((revision) => <details className="revision" key={revision.revision}>
            <summary>Revision {revision.revision} · {readable(revision.provider)} · {formatDate(revision.createdAt)}</summary>
            {revision.approvedAt && <small>Approved {formatDate(revision.approvedAt)}</small>}
            <strong>{revision.subject}</strong><p className="message-preview">{revision.body}</p>
            <ul className="plain-list">{revision.evidence.filter((item) => revision.factIds.includes(item.id)).map((item) => <li key={item.id}>{item.label} · {item.value}</li>)}</ul>
          </details>)}</div>
        </details>
        <details className="card section-card draft-more">
          <summary>Add a manual note</summary>
          <form className="section-body stack" onSubmit={(event) => {
            event.preventDefault()
            const form = event.currentTarget
            const inputs = new FormData(form)
            note.run(async () => {
              await api('/outreach/notes', { method: 'POST', body: {
                type: inputs.get('type'), notes: inputs.get('notes'), founderId: draft.founderId, draftId: draft.id,
              } })
              form.reset()
            }, 'Added to your activity history.')
          }}><label>Event<select name="type"><option value="NOTE">Note</option><option value="REPLY_REPORTED">Reply reported</option><option value="INTERVIEW_REPORTED">Interview reported</option></select></label>
            <label>Note<textarea name="notes" rows={3} required maxLength={600} /></label>
            <button type="submit" className="button" disabled={note.waiting}>Save note</button><Feedback action={note} /></form>
        </details>
      </div>
      <DraftContext draft={draft} panel={contextPanel} />
    </div>
  </>
}

export function DraftEditor({ id }) {
  const { search } = useLocation()
  const resource = useResource(`/drafts/${encodeURIComponent(id)}`)
  return <><Link className="text-link back-link" to={dashboardDetail('draft', null, search)}>← Back to email drafts</Link>
    <Resource resource={resource}>{(draft) => <DraftContent key={draft.id} initial={draft} />}</Resource>
  </>
}

export function Settings() {
  const data = useResource('/settings')
  const reference = useResource('/reference')
  const { search } = useLocation()
  const remove = useAction()
  const save = useAction()
  const dialog = useRef(null)
  const navigate = useNavigate()
  return <>
    <PageHeading title="Settings" description="Manage your account, privacy, and self-test availability." />
    <Resource resource={data}>{(settings) => <div className="profile-grid">
      <section className="card section-card">
        <header className="section-head"><h3>Account and privacy</h3><Badge tone="mint">Verified</Badge></header>
        <div className="section-body stack">
          <label>Account email<input type="email" value={settings.email} readOnly /></label>
          <p>Your confirmed facts, saved founders, drafts, and outreach history are private to your account.</p>
          <div className="actions"><ButtonLink to={{ ...dashboardSection('profile'), search }}>Edit profile or preferences</ButtonLink><ButtonLink to="/forgot">Reset password</ButtonLink></div>
        </div>
      </section>
      <section className="card section-card">
        <header className="section-head"><h3>Work preferences</h3></header>
        <div className="section-body">
          <Resource resource={reference}>{({ experienceLevels, workModes }) =>
            <form className="stack" onSubmit={(event) => {
              event.preventDefault()
              const values = new FormData(event.currentTarget)
              save.run(async () => {
                await api('/settings', { method: 'PATCH', body: { experienceLevel: values.get('experienceLevel') || null, workMode: values.get('workMode') || null } })
                data.reload()
              }, 'Preferences saved.')
            }}>
              <label>Experience level<select name="experienceLevel" defaultValue={settings.preferences.experienceLevel || ''}>
                <option value="">Choose an experience level</option>{experienceLevels.map((value) => <option key={value}>{value}</option>)}
              </select></label>
              <label>Work mode<select name="workMode" defaultValue={settings.preferences.workMode || ''}>
                <option value="">Choose a work mode</option>{workModes.map((value) => <option key={value}>{value}</option>)}
              </select></label>
              <button className="button" type="submit" disabled={save.waiting}>Save preferences</button><Feedback action={save} />
            </form>}
          </Resource>
        </div>
      </section>
      <section className="card section-card">
        <header className="section-head"><h3>Integrations</h3></header>
        <dl className="details-list section-body">
          <div><dt>Drafting</dt><dd>{settings.geminiEnabled ? 'Drafts use your confirmed profile. Gemini assistance is optional.' : 'Drafts use your confirmed profile and published information.'}</dd></div>
          <div><dt>Test email</dt><dd>{settings.emailIssue || (settings.canTest ? settings.emailMode === 'capture' ? 'Tests go to the local preview inbox.' : 'Tests can go to your verified email.' : 'Test delivery is unavailable for this account.')}</dd></div>
        </dl>
      </section>
      <section className="card section-card">
        <header className="section-head"><h3>Delete account</h3></header>
        <div className="section-body stack"><p>Deleting your account removes your profile, saved founders, drafts, test records, and history.</p>
          <button className="button danger-text" onClick={() => dialog.current.showModal()}>Delete my account</button></div>
      </section>
    </div>}</Resource>
    <dialog className="card modal" ref={dialog} aria-labelledby="delete-title">
      <h2 id="delete-title">Permanently delete your account?</h2>
      <form className="stack" onSubmit={(event) => {
        event.preventDefault()
        const password = new FormData(event.currentTarget).get('password')
        remove.run(async () => {
          await api('/auth/account', { method: 'DELETE', body: { password } })
          applySession(null)
          navigate('/', { replace: true })
        })
      }}><label>Confirm password<input required type="password" autoComplete="current-password" name="password" /></label>
        <div className="actions"><button className="button danger-button" type="submit" disabled={remove.waiting}>Delete account</button>
          <button className="button" type="button" onClick={() => dialog.current.close()}>Cancel</button></div><Feedback action={remove} /></form>
    </dialog>
  </>
}
