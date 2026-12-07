import { Link, useLocation } from 'react-router-dom'
import { dashboardSection } from './dashboard-navigation'
import { Badge, dayOnly, formatDate, readable } from './ui'

const discoveries = { PUBLISHED_FOUNDER: 'Public founder address', PUBLISHED_ROLE: 'Shared company inbox', INFERRED: 'Inferred candidate', UNAVAILABLE: 'Founder address unavailable' }
const routes = {
  mx: 'MX records found', 'implicit-address': 'Address record fallback', 'null-mx': 'Null MX', 'no-route': 'No mail route found',
  'dns-error': 'DNS temporarily inconclusive', nxdomain: 'Domain not found', 'invalid-mx': 'Conflicting MX records', unchecked: 'Unchecked',
}
const mailbox = { unknown: 'Unknown', independently_verified: 'Independently verified', rejected_with_evidence: 'Rejected with evidence' }
const association = { aligned: 'Matches company domain', different_domain: 'Different domain', unknown: 'Unknown' }
const freshness = {
  historical_recheck_required: 'Historical publication; current use unconfirmed',
  not_rechecked_in_this_pass: 'Publication carried forward from earlier research',
  publication_found_date_unknown: 'Publication date unavailable; current use unconfirmed',
}
const yesNo = (value) => value === null || value === undefined ? 'Unknown' : value ? 'Yes' : 'No'

function VerificationDetails({ record }) {
  const checks = record.checks || {}
  const dns = checks.dns
  const dnsChecks = [['MX', dns?.mx], ['A', dns?.a], ['AAAA', dns?.aaaa], ['NS', dns?.ns]]
  const fields = [
    ['Domain', checks.domain || 'Unknown'],
    ['Syntax', readable(checks.syntax || record.syntaxStatus)],
    ['Domain existence', readable(dns?.existence || 'unknown')],
    ['Mail routing', routes[dns?.routing || record.domainStatus] || 'Unchecked'],
    ['Company domain', association[checks.companyAssociation] || 'Unknown'],
    ['Shared-style local part', yesNo(checks.roleBased)],
    ['Disposable domain', checks.disposableDomain === 'not_listed' ? 'Outside checked list' : readable(checks.disposableDomain || 'unknown')],
    ['Matching address records', checks.duplicateCount ?? 'Unknown'],
    ['Source classification', readable(checks.sourceClass || 'unknown')],
    ...(checks.pattern ? [['Documented pattern', `${checks.pattern.format} · ${readable(checks.pattern.outcome)}`]] : []),
  ]
  return <details className="revision contact-details">
    <summary>Individual checks and history</summary>
    <dl className="details-list">{fields.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    {dns && <dl className="details-list">{dnsChecks.map(([label, result]) => <div key={label}>
      <dt>{label} lookup</dt><dd>{result ? `${readable(result.state)}${result.code ? ` · ${result.code}` : ''}` : 'Skipped'}</dd>
    </div>)}</dl>}
    {dns?.mx?.values.length > 0 && <ul className="plain-list">{dns.mx.values.map(({ exchange, priority }) =>
      <li key={`${exchange}:${priority}`}>{exchange || '.'} · Priority {priority}</li>)}</ul>}
    {record.history?.length > 0 && <ul className="plain-list" aria-label="Verification history">{record.history.map((item) =>
      <li key={item.id}>{formatDate(item.checkedAt)} · {readable(item.domainStatus)} · {routes[item.checks?.dns?.routing] || 'Routing unavailable'}</li>)}</ul>}
    {record.suppliedDnsHistory?.length > 0 && <>
      <h5>Supplied DNS attempts</h5>
      <ul className="plain-list">{record.suppliedDnsHistory.map((item) => <li key={item.checkedAt}>
        {formatDate(item.checkedAt)} · {readable(item.status)} ({item.detail}) · Mailbox unchecked
      </li>)}</ul>
    </>}
  </details>
}

export function ContactReport({ contacts, reviews }) {
  const { search } = useLocation()
  return <section className="card section-card" aria-labelledby="contact-verification">
    <header className="section-head"><div><h4 id="contact-verification">Contact verification</h4><p>Publication, domain routing, and mailbox evidence are checked separately.</p></div></header>
    <div className="section-body stack">
      {!contacts.length && <p>No contact research is available for this profile.</p>}
      {contacts.map((record) => <article key={record.id} className="contact-record">
        <div className="actions">
          <Badge tone={record.origin === 'INFERRED' ? 'yellow' : record.address ? 'lilac' : 'neutral'}>{discoveries[record.origin]}</Badge>
          {record.address && <Badge tone={record.verificationStatus === 'valid' ? 'mint' : record.verificationStatus === 'invalid' ? 'coral' : 'neutral'}>
            {record.verificationStatus === 'valid' ? 'Domain configured' : record.verificationStatus === 'invalid' ? 'Domain issue' : 'Domain status unknown'}
          </Badge>}
        </div>
        {record.address && <p className="contact-address">{record.address}</p>}
        <dl className="details-list">
          {record.discoveryMethod && <div><dt>Discovery</dt><dd>{readable(record.discoveryMethod)}</dd></div>}
          {record.contactType && record.address && <div><dt>Published purpose</dt><dd>{readable(record.contactType)}</dd></div>}
          {(record.sourceReviewedAt || record.discoveredAt) && <div><dt>Source reviewed</dt><dd>{dayOnly(record.sourceReviewedAt || record.discoveredAt)}</dd></div>}
          {record.sourcePublishedAt && <div><dt>Published</dt><dd>{record.sourcePublishedAt}</dd></div>}
          {record.contactFreshness && <div><dt>Publication freshness</dt><dd>{freshness[record.contactFreshness] || readable(record.contactFreshness)}</dd></div>}
          {record.address && <><div><dt>Mailbox evidence</dt><dd>{mailbox[record.mailboxStatus] || 'Unknown'}</dd></div>
            <div><dt>Last routing check</dt><dd>{record.history?.[0] ? formatDate(record.history[0].checkedAt) : 'No recorded check'}</dd></div></>}
        </dl>
        {record.sourceContext ? <p>{record.sourceContext}</p> :
          record.discoveryEvidence && record.discoveryEvidence !== record.address && <p>{record.discoveryEvidence}</p>}
        {record.researchNotes && <p className="muted">{record.researchNotes}</p>}
        {record.origin === 'INFERRED' && <p className="muted">This address follows a documented naming convention. See the mailbox evidence for its verification status.</p>}
        {record.source && <a className="text-link" href={record.source.url} target="_blank" rel="noreferrer">Publication source</a>}
        {record.mailboxEvidence && <p>{record.mailboxEvidence.finding} <a className="text-link" href={record.mailboxEvidence.url} target="_blank" rel="noreferrer">Mailbox evidence</a></p>}
        {record.address && <VerificationDetails record={record} />}
      </article>)}
      {reviews.length > 0 && <details className="revision"><summary>Reviewed sources</summary>
        <ul className="plain-list">{reviews.map((review) => <li key={review.key}>
          {review.outcome} {review.context && `${review.context} `}Checked {dayOnly(review.checkedAt)}. <a className="text-link" href={review.url} target="_blank" rel="noreferrer">Source</a>
        </li>)}</ul>
      </details>}
      <p className="muted">DNS shows which mail routes a domain advertises. Mailbox status requires separate evidence. All directory contacts are excluded from self-test delivery.</p>
      <Link className="text-link" to={{ ...dashboardSection('research'), search }}>Directory research and costs</Link>
    </div>
  </section>
}
