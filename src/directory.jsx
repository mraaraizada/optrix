import { useEffect, useRef } from 'react'
import { Link, useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import { api, useAction, useResource } from './api'
import { dashboardDetail, dashboardSection, useDashboardFilters } from './dashboard-navigation'
import { Icon } from './icons'
import { ContactReport } from './contact-report'
import { Avatar, Badge, ButtonLink, dayOnly, Empty, Events, Feedback, PageHeading, Pager, readable, Resource } from './ui'

const metricCards = [
  { key: 'founders', label: 'Founders in directory', section: 'discover' },
  { key: 'saved', label: 'Saved founders', section: 'saved' },
  { key: 'drafts', label: 'Active drafts', section: 'drafts' },
  { key: 'attempts', label: 'Self-tests', section: 'outreach' },
]

function MetricCard({ count, metric, search }) {
  return <Link className="metric-card" to={{ ...dashboardSection(metric.section), search }}>
    <div className="metric-value">{count}</div>
    <div className="metric-label">{metric.label}<Icon name="arrow-up-right" size={13} /></div>
  </Link>
}

function MatchBadge({ value }) {
  return value.coverage
    ? <span className={`score-pill ${value.score >= 50 ? 'score-high' : ''}`}><strong>{value.score}</strong><span>/ 100</span></span>
    : <span className="muted">Score unavailable</span>
}

export function DashboardOverview() {
  const state = useResource('/dashboard')
  const { toolbar } = useOutletContext()
  const { search } = useLocation()
  return <>
    <PageHeading title="Overview" description="Find your next connection and pick up where you left off.">{toolbar}</PageHeading>
    <Resource resource={state}>{({ counts, top, activity, profile }) => <>
      <section className="card metric-grid" aria-label="Workspace totals">{metricCards.map((metric) => {
        const display = profile && metric.key === 'founders' ? { ...metric, key: 'matches', label: 'Founder matches' } : metric
        return <MetricCard key={metric.key} metric={display} search={search} count={counts[display.key]} />
      })}</section>
      <div className="overview-grid">
        <section className="card section-card">
          <header className="section-head"><div><h2>{profile ? 'Top founder matches' : 'Explore the directory'}</h2><p>{profile ? 'Ranked using your confirmed profile.' : 'Confirm your profile to see personalised ranking.'}</p></div><Link className="text-link" to={{ ...dashboardSection('discover'), search }}>View directory <Icon name="arrow-up-right" size={15} /></Link></header>
          {top.length ? <ul className="match-list">{top.map((founder) => <li key={founder.id}>
            <Link className="person" to={dashboardDetail('founder', founder.id, search)}><Avatar name={founder.name} /><span><strong>{founder.name}</strong><small>{founder.role} · {founder.company.name}</small></span></Link>
            <MatchBadge value={founder.match} />
          </li>)}</ul> : <p className="table-empty">The source directory is empty.</p>}
        </section>
        <section className="card section-card next-step">
          <p className="eyebrow">Your next step</p>
          <h2>{profile ? 'Build your shortlist' : 'Confirm your profile'}</h2>
          <p>{profile ? 'Save founders who interest you, then review their background before writing an introduction.' : 'Add a few skills, projects, or target roles to get founder matches based on your background.'}</p>
          <ButtonLink to={{ ...dashboardSection(profile ? 'saved' : 'profile'), search }} primary>{profile ? 'View saved founders' : 'Set up my profile'}</ButtonLink>
          {profile && <small>Profile updated {dayOnly(profile.confirmedAt)}</small>}
        </section>
      </div>
      <section className="card section-card activity-card">
        <header className="section-head"><div><h2>Recent activity</h2><p>Approvals, drafts, and self-test history.</p></div><Link className="text-link" to={{ ...dashboardSection('outreach'), search }}>View outreach</Link></header>
        <Events items={activity} compact />
      </section>
    </>}</Resource>
  </>
}

function FounderRow({ founder, refreshing, saved, rank }) {
  const action = useAction()
  const { search } = useLocation()
  const detail = dashboardDetail('founder', founder.id, search, saved ? 'saved' : 'discover')
  const signals = ['background', 'technical', 'role', 'domain'].flatMap((kind) =>
    founder.match.components[kind].matches.map(({ label }) => readable(label)))
  return <li className="founder-row">
    <span className="founder-rank">{rank}</span>
    <Link className="person founder-identity" to={detail}><Avatar name={founder.name} /><span><strong>{founder.name}</strong><small>{founder.role}</small></span></Link>
    <div className="founder-company"><strong>{founder.company.name}</strong><small>{founder.company.sector} · {founder.company.location || 'Location unavailable'}</small></div>
    <div className="founder-relevance"><MatchBadge value={founder.match} />
      {signals.length > 0 && <small>{[...new Set(signals)].slice(0, 2).join(' · ')}</small>}
    </div>
    <div className="founder-actions">
      <button type="button" className={`icon-button save-button${founder.isSaved ? ' is-saved' : ''}`} aria-label={founder.isSaved ? `Remove ${founder.name} from saved founders` : `Save ${founder.name}`}
        aria-pressed={founder.isSaved} disabled={action.waiting || refreshing}
        onClick={() => action.run(() => api(`/saved/${founder.id}`, { method: founder.isSaved ? 'DELETE' : 'POST' }))}><Icon name="bookmark" size={17} /></button>
      <Link className="text-link" to={detail}>View profile <Icon name="arrow-up-right" size={14} /></Link>
    </div>
    {(action.error || action.message) && <div className="founder-feedback"><Feedback action={action} /></div>}
  </li>
}

export function Discover({ saved = false }) {
  const [search, setSearch] = useDashboardFilters(saved ? 'saved' : 'discover')
  const { search: dashboardSearch } = useLocation()
  const active = search.toString()
  const state = useResource(`/${saved ? 'saved' : 'founders'}?${active}`)
  const title = saved ? 'Saved founders' : 'Discover founders'
  const keyToLabel = { sector: 'All sectors', location: 'All locations', role: 'All roles' }

  function filter(event) {
    event.preventDefault()
    const query = new URLSearchParams()
    for (const [key, value] of new FormData(event.currentTarget)) if (value.trim()) query.set(key, value.trim())
    setSearch(query)
  }

  return <>
    <PageHeading title={title} description={saved ? 'Revisit the founders on your shortlist.' : 'Explore Indian startups and see what connects you to each founder.'} />
    <form className="filters directory-filters" key={active} onSubmit={filter}>
      <label className="directory-search">Founder or company<input name="q" type="search" maxLength={100} defaultValue={search.get('q') || ''} placeholder="Search by name, startup, or skill" /></label>
      {Object.entries(keyToLabel).map(([key, label]) => <label key={key}>{readable(key)}
        <select name={key} defaultValue={search.get(key) || ''}><option value="">{label}</option>
          {[...new Set([...(state.data?.filters?.[`${key}s`] || []), search.get(key)].filter(Boolean))].map((value) => <option key={value} value={value}>{value}</option>)}</select>
      </label>)}
      <label>Sort by<select name="sort" defaultValue={search.get('sort') || 'relevance'}><option value="relevance">Relevance</option><option value="name">Founder name</option><option value="company">Company name</option></select></label>
      <button className="button" type="submit">Apply filters</button>
      {active && <button className="button quiet" type="button" onClick={() => setSearch({})}>Clear</button>}
    </form>
    <Resource resource={state}>{({ items, total, page, pageCount, hasProfile }) => <>
      {!saved && !hasProfile && <div className="notice notice-row"><span>Confirm your profile to get personalised match scores.</span><Link className="text-link" to={{ ...dashboardSection('profile'), search: dashboardSearch }}>Set up profile</Link></div>}
      {items.length ? <div className="card founder-directory">
        <header className="directory-results"><strong>{saved ? 'Shortlist' : 'Founder results'}</strong><span>{total} {total === 1 ? 'founder' : 'founders'}</span></header>
        <div className="founder-columns" aria-hidden="true"><span>#</span><span>Founder</span><span>Startup</span><span>Relevance</span><span>Actions</span></div>
        <ol className="founder-list" aria-label={saved ? 'Saved founder results' : 'Founder results'}>{items.map((founder, index) =>
          <FounderRow key={founder.id} founder={founder} rank={(page - 1) * 12 + index + 1} refreshing={state.refreshing} saved={saved} />)}</ol>
      </div> :
        <Empty title={saved && !active ? 'Your shortlist is empty' : 'No founders match these filters'} description={saved && !active ? 'Save a founder from the directory to keep them here.' : 'Clear some filters and search again.'}>
          {saved && !active ? <ButtonLink to={{ ...dashboardSection('discover'), search: dashboardSearch }}>Discover founders</ButtonLink> : <button className="button" onClick={() => setSearch({})}>Clear filters</button>}
        </Empty>}
      <Pager page={page} pageCount={pageCount} onChange={(next) => setSearch((params) => { const result = new URLSearchParams(params); result.set('page', String(next)); return result })} />
    </>}</Resource>
  </>
}

export const goals = { internship: 'Internship inquiry', 'early-career': 'Early-career opportunities', project: 'Project collaboration', conversation: 'Career conversation' }
export const tones = { warm: 'Warm', direct: 'Direct', formal: 'Formal' }

export function DraftOptions({ defaults = {}, aiEnabled = false }) {
  return <>
    <label>Goal<select name="goal" defaultValue={defaults.goal || 'internship'}>{Object.entries(goals).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    <label>Tone<select name="tone" defaultValue={defaults.tone || 'warm'}>{Object.entries(tones).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    {aiEnabled && <label className="check-label"><input type="checkbox" name="consent" />Let Gemini select from fact labels and match signals. Google may use submitted data to improve its services.</label>}
  </>
}

function EvidenceList({ sources }) {
  return <ul className="evidence-list">
    {sources.map((source) => <li key={source.id}>
      <div><Badge>{readable(source.factKey)}</Badge><small>{source.publishedAt && `Published ${source.publishedAt} · `}Checked {dayOnly(source.checkedAt)}</small></div>
      <p>{source.factValue}</p>
      <a className="text-link" href={source.url} target="_blank" rel="noreferrer">{new URL(source.url).hostname}<Icon name="external" size={14} /></a>
    </li>)}
  </ul>
}

const componentLabels = { technical: 'Technical contribution', role: 'Target role relevance', domain: 'Domain interest', background: 'Shared background' }
const researchTasks = {
  research_public_professional_contact: 'Research individual professional contact',
  confirm_current_role: 'Confirm current role',
  research_background: 'Research founder background',
  recheck_contact_publication_freshness: 'Recheck publication freshness',
  retry_domain_dns: 'Check domain routing again',
  resolve_identity_conflict: 'Resolve conflicting identity records',
}

function FounderFacts({ facts, queue }) {
  const groups = [
    ['Previous companies', ['prior_company']],
    ['Education', ['institution', 'education_field']],
    ['Professional skills', ['professional_skill']],
  ]
  return <div className="section-body stack">
    {groups.map(([label, kinds]) => {
      const items = facts.filter(({ kind }) => kinds.includes(kind))
      return items.length > 0 && <div className="founder-fact-group" key={label}>
        <h3>{label}</h3><ul className="plain-list">{items.map((fact) => <li key={fact.externalId}>
          <strong>{fact.value}</strong><span>· {fact.matchReviewedAt ? 'Reviewed for matching' : 'Source-reported'}</span>
          {fact.notes && <p className="muted">{fact.notes}</p>}
          <a className="text-link" href={fact.source.url} target="_blank" rel="noreferrer">Source</a>
        </li>)}</ul>
      </div>
    })}
    {queue?.tasks?.length > 0 && <details className="revision">
      <summary>Areas for follow-up research</summary>
      <ul className="plain-list">{queue.tasks.map((task) => <li key={task}>{researchTasks[task]}</li>)}</ul>
    </details>}
  </div>
}

export function FounderDetail({ id }) {
  const { search, hash } = useLocation()
  const founder = useResource(`/founders/${encodeURIComponent(id)}`)
  const config = useResource('/config', true)
  const action = useAction()
  const draft = useAction()
  const navigate = useNavigate()
  const evidence = useRef(null)
  const loaded = Boolean(founder.data)
  const back = dashboardDetail('founder', null, search)
  useEffect(() => {
    if (hash !== '#source-evidence' || !evidence.current) return
    evidence.current.focus({ preventScroll: true })
    evidence.current.scrollIntoView({ block: 'start' })
  }, [hash, loaded])
  return <><Link className="text-link back-link" to={back}>{back.hash === '#saved' ? '← Back to saved founders' : '← Back to discover'}</Link>
    <Resource resource={founder}>{(item) => <div className="detail-layout">
      <header className="founder-detail-head">
        <div className="person"><Avatar name={item.name} size="large" /><div><h1>{item.name}</h1>
          <p>{item.role} · {item.company.name}</p>
          <small>{item.roleConfirmed ? 'Founder role confirmed' : 'Role as reported'}{item.roleSourceReviewedAt && ` · Reviewed ${dayOnly(item.roleSourceReviewedAt)}`}</small>
        </div></div>
        <button className="button" disabled={action.waiting || founder.refreshing} type="button"
          onClick={() => action.run(() => api(`/saved/${item.id}`, { method: item.isSaved ? 'DELETE' : 'POST' }))}><Icon name="bookmark" size={17} />{item.isSaved ? 'Remove from saved' : 'Save founder'}</button>
      </header>
      <Feedback action={action} />
      <div className="profile-grid founder-detail-grid">
        <div className="stack">
        <section className="card section-card">
          <header className="section-head"><div><p className="eyebrow">Company overview</p><h2>{item.company.name}</h2><p>{item.company.location || 'Location unavailable'}</p></div><Badge>{item.company.sector}</Badge></header>
          <div className="section-body stack">
            <p>{item.company.description}</p>
            <dl className="details-list">
              <div><dt>Connection to India</dt><dd>{item.company.indiaBasis}</dd></div>
              {item.company.stage && <div><dt>Stage as reported</dt><dd>{item.company.stage}</dd></div>}
            </dl>
            <div className="actions">
            {(item.company.websiteUrl || item.company.domain) && <a className="text-link" href={item.company.websiteUrl || `https://${item.company.domain}`} target="_blank" rel="noreferrer">Company website <Icon name="external" size={15} /></a>}
            {item.company.careersUrl && <a className="text-link" href={item.company.careersUrl} target="_blank" rel="noreferrer">Company careers page <Icon name="external" size={15} /></a>}
            </div>
          </div>
        </section>
        <section className="card section-card">
          <header className="section-head"><h2>Professional background</h2></header>
          <div className="section-body stack"><p>{item.background || 'Background information is unavailable.'}</p>
            {item.researchNote && <p className="notice">{item.researchNote}</p>}
            {item.profileUrl && <a className="text-link" href={item.profileUrl} target="_blank" rel="noreferrer">Public profile <Icon name="external" size={15} /></a>}
          </div>
          {(item.facts?.length > 0 || item.researchQueue) && <FounderFacts facts={item.facts} queue={item.researchQueue} />}
        </section>
        <section ref={evidence} className="card section-card" id="source-evidence" tabIndex={-1}>
          <header className="section-head"><div><h4>Source evidence</h4><p>Public records used in this profile.</p></div></header>
          <EvidenceList sources={[...item.sources, ...item.company.sources]} />
        </section>
        </div>
        <div className="stack">
        <section className="card section-card">
          <header className="section-head"><div><h2>Why you match</h2><p>{item.match.coverage}% of the score has enough evidence to assess.</p></div><MatchBadge value={item.match} /></header>
          <div className="section-body stack">
            {Object.entries(item.match.components).map(([name, component]) => <div className="score-component" key={name}>
              <div><strong>{componentLabels[name]}</strong><span>{component.status === 'unknown' ? 'Unknown' : `${component.points} / ${component.weight}`}</span></div>
              <progress value={component.points} max={component.weight} aria-label={componentLabels[name]} />
              <small>{component.matches.length ? component.matches.map((match) =>
                match.target && match.label !== match.target ? `${readable(match.label)} aligns with ${readable(match.target)}` : readable(match.label))
                .join(' · ') : component.status === 'unknown' ? 'More profile or source evidence is needed.' : 'No overlap in the available evidence.'}</small>
              {component.evidenceIds.length > 0 && <small><Link className="text-link" to={{ search, hash: '#source-evidence' }}>View source evidence</Link></small>}
            </div>)}
            <p className="muted">The score reflects how your background aligns with the information available.</p>
            {item.company.technicalBasis && <small>Technical tags reflect analyst assessment of the company’s product.</small>}
          </div>
        </section>
          <section className="card section-card introduction-panel">
            <header className="section-head"><div><h2>Write an introduction</h2><p>Choose a goal and tone. You’ll review the draft before testing it.</p></div></header>
            <div className="section-body">
              {item.hasProfile ? <form className="stack" onSubmit={(event) => {
                event.preventDefault()
                const form = new FormData(event.currentTarget)
                draft.run(async () => {
                  const created = await api('/drafts', { method: 'POST', body: { founderId: item.id, goal: form.get('goal'), tone: form.get('tone'), consent: form.has('consent') } })
                  navigate(dashboardDetail('draft', created.id, search))
                })
              }}><DraftOptions aiEnabled={config.data?.geminiEnabled} /><button className="button primary" disabled={draft.waiting}>{draft.waiting ? 'Generating…' : 'Generate draft'}</button><Feedback action={draft} /></form>
                : <ButtonLink to={{ ...dashboardSection('profile'), search }} primary>Confirm your profile</ButtonLink>}
            </div>
          </section>
          <ContactReport contacts={item.contact} reviews={item.contactReviews} />
        </div>
      </div>
    </div>}</Resource>
  </>
}
