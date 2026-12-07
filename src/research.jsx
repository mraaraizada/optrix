import { Link, useLocation } from 'react-router-dom'
import { useResource } from './api'
import { dashboardDetail } from './dashboard-navigation'
import { Badge, PageHeading, Resource, dayOnly, formatDate } from './ui'

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

function ReportCard({ title, metrics, children }) {
  return <section className="card section-card">
    <header className="section-head"><h3>{title}</h3></header>
    <div className="section-body stack">
      <dl className="details-list">{metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {children}
    </div>
  </section>
}

export function ResearchReport() {
  const { search } = useLocation()
  const report = useResource('/directory-quality')
  return <>
    <PageHeading title="Directory research" description="Source coverage, contact checks, and the cost of expanding the research." />
    <Resource resource={report}>{({ companies, founders, industries, sources, contacts, missing, integrity, verifiedAt, researchAt, research, dataset }) =>
      <div className="profile-grid">
        {dataset && <ReportCard title={`Supplied dataset v${dataset.version}`} metrics={[
          ['Startups', dataset.companies], ['Founders', dataset.founders], ['Founder background summaries', dataset.foundersWithBackground],
          ['Source records', dataset.evidenceRecords], ['Structured facts', dataset.facts],
          ['Facts reviewed for matching', dataset.matchReviewedFacts], ['Eligible facts awaiting review', dataset.awaitingMatchReview],
          ['Individual publications', dataset.publishedIndividual], ['Historical individual publications', dataset.historicalIndividual],
          ['Research queues still open at import', dataset.queuedFounders], ['Follow-up source reviews', dataset.queueReviewEntries],
        ]}>
          <p className="muted">{dataset.researchScope?.scope}</p>
        </ReportCard>}
        <ReportCard title="Data coverage" metrics={[
          ['Companies', companies], ['Founders', founders], ['Industries', industries.length],
          ['Evidence records', sources.records], ['Distinct source URLs', sources.urls],
          ['Companies with sources', sources.companiesCovered], ['Founders with sources', sources.foundersCovered],
          ['Last research date', dayOnly(researchAt)],
        ]}>
          <details className="revision"><summary>Industry coverage</summary><ul className="plain-list">{industries.map(({ name, count }) =>
            <li key={name}>{name} <Badge>{count}</Badge></li>)}</ul></details>
        </ReportCard>
        <ReportCard title="Contact coverage" metrics={[
          ['Public individual addresses', contacts.publishedIndividual], ['Shared inboxes', contacts.shared], ['Inferred candidates', contacts.inferred],
          ['Founders with no individual address', contacts.foundersWithoutIndividual], ['Addresses checked', contacts.checkedAddresses],
          ['Addresses with valid routing', contacts.validDomains], ['Addresses with invalid routing', contacts.invalidDomains], ['Addresses with unknown routing', contacts.unknownDomains],
          ['Independently verified mailboxes', contacts.independentlyVerified], ['Mailbox rejection with evidence', contacts.rejected],
          ['Unknown mailbox status', contacts.mailboxUnknown], ['Last verification run', formatDate(verifiedAt)],
          ...(dataset ? [['Supplied DNS observations', dataset.dns.historyCount],
            ['Last supplied DNS attempt', formatDate(dataset.dns.lastSuppliedAttempt)],
            ['Supplied domains retried', `${dataset.dns.retriedDomains} of ${dataset.dns.targetDomains}`],
            ['Retried domains with valid routing', dataset.dns.validDomains]] : []),
        ]}>
          <p className="muted">Routing results count address records. Each domain is looked up once per run. DNS gives no individual mailbox confirmation.</p>
        </ReportCard>
        <ReportCard title="Research effort and cost" metrics={[
          ['Recorded contact research entries', research.reviewedContactAttempts], ['Timed founder reviews', research.timedFounders],
          ['Recorded focused review time', `${research.recordedSeconds} seconds`],
          ['Individual addresses found in timed reviews', research.observedIndividualFound],
          ['Direct software and API spend', rupees.format(research.directSpendInr)],
          ['Labour assumption per hour', rupees.format(research.hourlyInr)],
          ['Focused labour estimate per 1,000', research.focusedLabourPerThousand === null ? 'Unknown' : rupees.format(research.focusedLabourPerThousand)],
          ['Full research labour per 1,000', research.planningLabourPerThousand.map((value) => rupees.format(value)).join('–')],
        ]}>
          <p className="muted">{research.planningMinutes.join('–')} minutes per founder for the full estimate. The focused estimate uses a small, targeted sample.</p>
          {dataset?.packCost && <details className="revision"><summary>Supplied v3 cost scenarios</summary>
            <p>{dataset.packCost.sample}</p>
            <ul className="plain-list">{dataset.packCost.illustrative_scenarios.map((item) =>
              <li key={item.minutes_per_founder}>{item.minutes_per_founder} min per founder at {rupees.format(item.hourly_rate_inr)}/hr · {rupees.format(item.labour_cost_inr)} labour per 1,000</li>
            )}</ul>
            <p className="muted">{dataset.packCost.limitations}</p>
          </details>}
        </ReportCard>
        <ReportCard title="Gaps and consistency" metrics={[
          ['Company websites unavailable', missing.companyWebsites], ['Cities unavailable', missing.locations],
          ['Founder backgrounds unavailable', missing.backgrounds], ['Professional profile links unavailable', missing.professionalProfiles],
          ['Roles awaiting independent confirmation', missing.independentlyConfirmedRoles],
          ['Duplicate company domains', integrity.duplicateCompanyDomains], ['Duplicate founder identities', integrity.duplicateFounderIdentities],
          ['Duplicate address records', contacts.duplicateAddresses], ['Invalid contact relationships', integrity.invalidContactRelationships],
          ['Conflicting role records', integrity.conflictingRoles.length],
          ['Identity conflicts pending research', integrity.identityConflicts?.length ?? 0],
        ]}>
          {integrity.identityConflicts?.map(({ id, name, note }) => <details className="revision" key={id}>
            <summary>{name} · Identity research</summary><p>{note}</p>
            <Link className="text-link" to={dashboardDetail('founder', id, search)}>Open founder profile</Link>
          </details>)}
          {integrity.conflictingRoles.map(({ id, name, assertions }) => <details className="revision" key={id}>
            <summary>{name} · Different offices reported</summary>
            <ul className="plain-list">{assertions.map(({ value, url }) => <li key={`${value}:${url}`}>
              {value} <a className="text-link" href={url} target="_blank" rel="noreferrer">Source</a>
            </li>)}</ul>
            <Link className="text-link" to={dashboardDetail('founder', id, search)}>Open founder profile</Link>
          </details>)}
        </ReportCard>
      </div>}
    </Resource>
  </>
}
