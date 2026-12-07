import { readFileSync } from 'node:fs'
import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { normalizedAddress } from './contacts.ts'
import { normalise } from './matching.ts'

const effort = z.object({
  hourlyInr: z.number().nonnegative(), directSpendInr: z.number().nonnegative(),
  planningMinutes: z.tuple([z.number().nonnegative(), z.number().nonnegative()]),
  observations: z.array(z.object({
    description: z.string().min(1), startedAt: z.iso.datetime(), endedAt: z.iso.datetime(),
    companies: z.number().int().positive(), founders: z.number().int().positive(), publishedIndividualFound: z.number().int().nonnegative(),
  }).refine(({ startedAt, endedAt, founders, publishedIndividualFound }) =>
    startedAt < endedAt && publishedIndividualFound <= founders)),
}).parse(JSON.parse(readFileSync(new URL('../../../data/research-effort.json', import.meta.url), 'utf8')))

function duplicates(values: string[]) {
  return values.length - new Set(values).size
}
function latest(dates: (Date | null)[]) {
  return dates.reduce<Date | null>((recent, date) => date && (!recent || recent < date) ? date : recent, null)
}
function office(value: string) {
  const key = normalise(value)
  const offices: [RegExp, string][] = [
    [/\b(ceo|chief executive officer)\b/, 'ceo'], [/\b(cto|chief technology officer)\b/, 'cto'],
    [/\b(cpo|chief product officer)\b/, 'cpo'], [/\b(md|managing director)\b/, 'md'],
  ]
  return offices.flatMap(([pattern, name]) => pattern.test(key) ? [name] : [])
}

export async function directoryQuality(db: PrismaClient) {
  const [companies, founders, sources, contacts, checks, mailboxes, reviews, facts, queue, dnsHistory, reference] = await db.$transaction([
    db.company.findMany({ select: { id: true, externalId: true, domain: true, websiteUrl: true, location: true, sector: true, reviewedAt: true } }),
    db.founder.findMany({ select: { id: true, externalId: true, companyId: true, name: true, background: true, profileUrl: true,
      roleConfirmed: true, reviewedAt: true, backgroundEvidenceStatus: true, researchNote: true } }),
    db.source.findMany({ select: { id: true, key: true, companyId: true, founderId: true, url: true, factKey: true, factValue: true, supportedFields: true, checkedAt: true } }),
    db.contactResearch.findMany({ select: { id: true, externalId: true, companyId: true, founderId: true, sourceId: true, origin: true,
      address: true, discoveredAt: true, contactFreshness: true } }),
    db.$queryRaw<{ contactId: string; address: string; domainStatus: string; checkedAt: Date }[]>`
      SELECT DISTINCT ON (v."contactId") v."contactId", v.address, v."domainStatus", v."checkedAt"
      FROM "ContactVerification" v JOIN "ContactResearch" c ON c.id = v."contactId" AND c.address = v.address
      ORDER BY v."contactId", v."checkedAt" DESC, v.id`,
    db.$queryRaw<{ contactId: string; address: string; status: string }[]>`
      SELECT DISTINCT ON (v."contactId") v."contactId", v.address, v.status
      FROM "ContactMailboxEvidence" v JOIN "ContactResearch" c ON c.id = v."contactId" AND c.address = v.address
      ORDER BY v."contactId", v."checkedAt" DESC, v.id`,
    db.contactReview.findMany({ select: { key: true, founderExternalId: true, checkedAt: true } }),
    db.founderFact.findMany({ select: { matchReviewedAt: true, eligibleForReview: true } }),
    db.founderResearchQueue.findMany({ select: { tasks: true, exhaustive: true } }),
    db.datasetDnsObservation.findMany({ select: { domain: true, checkedAt: true }, orderBy: { checkedAt: 'desc' } }),
    db.directoryReference.findMany({ where: { key: { in: ['v3_pack_cost', 'v3_research_scope', 'v3_dns_retry_domains'] } } }),
  ], { isolationLevel: 'RepeatableRead' })
  const published = contacts.filter((item) => item.address && item.origin === 'PUBLISHED_FOUNDER')
  const shared = contacts.filter((item) => item.address && item.origin === 'PUBLISHED_ROLE')
  const inferred = contacts.filter((item) => item.address && item.origin === 'INFERRED')
  const foundersWithAddress = new Set([...published, ...inferred].flatMap(({ founderId }) => founderId ?? []))
  const latestDomain = new Map<string, string>()
  const latestMailbox = new Map<string, string>()
  const byContact = new Map(contacts.map((row) => [row.id, row.address]))
  for (const row of checks) if (byContact.get(row.contactId) === row.address && !latestDomain.has(row.contactId)) latestDomain.set(row.contactId, row.domainStatus)
  for (const row of mailboxes) if (byContact.get(row.contactId) === row.address && !latestMailbox.has(row.contactId)) latestMailbox.set(row.contactId, row.status)
  const hasAddress = contacts.filter(({ address }) => address).length
  const byFounder = new Map(founders.map((row) => [row.id, row.companyId]))
  const bySource = new Map(sources.map((row) => [row.id, row]))
  const mismatches = contacts.filter(({ companyId, founderId, sourceId, address }) => {
    const source = sourceId ? bySource.get(sourceId) : undefined
    return (founderId !== null && byFounder.get(founderId) !== companyId) ||
      (Boolean(address) && !source) || (source && (source.companyId !== companyId || (source.founderId && founderId && source.founderId !== founderId)))
  }).length
  const roleSources = new Map<string, { value: string; url: string; office: string[] }[]>()
  for (const item of sources) {
    if (!item.founderId) continue
    const text = item.factKey === 'role' ? item.factValue :
      item.key.startsWith('pack:') && item.supportedFields.includes('role_as_reported') ? item.factValue.split(' · ')[1] : null
    if (!text) continue
    const tags = office(text)
    if (!tags.length) continue
    const known = roleSources.get(item.founderId) ?? []
    known.push({ value: text, url: item.url, office: tags })
    roleSources.set(item.founderId, known)
  }
  const conflictingRoles = founders.flatMap(({ id, name }) => {
    const assertions = roleSources.get(id) ?? []
    const conflict = assertions.some((item) => assertions.some((other) =>
      item.url !== other.url && item.office.every((tag) => !other.office.includes(tag))))
    return conflict ? [{ id, name, assertions: assertions.map(({ value, url }) => ({ value, url })) }] : []
  })
  const recordedSeconds = effort.observations.reduce((total, row) => total + (Date.parse(row.endedAt) - Date.parse(row.startedAt)) / 1000, 0)
  const timedFounders = effort.observations.reduce((total, row) => total + row.founders, 0)
  const packCost = reference.find(({ key }) => key === 'v3_pack_cost')?.value ?? null
  const researchScope = reference.find(({ key }) => key === 'v3_research_scope')?.value ?? null
  const plannedRetries = reference.find(({ key }) => key === 'v3_dns_retry_domains')?.value
  const retryDomains = new Set(Array.isArray(plannedRetries) ? plannedRetries.filter((item) => typeof item === 'string') : [])
  const retriedDomains = new Map<string, typeof checks[number]>()
  for (const row of checks) {
    const domain = normalizedAddress(row.address)?.domain
    const previous = domain && retriedDomains.get(domain)
    if (domain && retryDomains.has(domain) && (!previous || previous.checkedAt < row.checkedAt)) retriedDomains.set(domain, row)
  }
  const packFounders = founders.filter(({ externalId }) => externalId)
  return {
    companies: companies.length, founders: founders.length,
    dataset: packCost ? {
      version: '3.0', companies: companies.filter(({ externalId }) => externalId).length, founders: packFounders.length,
      foundersWithBackground: packFounders.filter(({ backgroundEvidenceStatus }) => backgroundEvidenceStatus === 'source_reported').length,
      evidenceRecords: sources.filter(({ key }) => key.startsWith('pack:')).length, facts: facts.length,
      matchReviewedFacts: facts.filter(({ matchReviewedAt }) => matchReviewedAt).length,
      awaitingMatchReview: facts.filter(({ eligibleForReview, matchReviewedAt }) => eligibleForReview && !matchReviewedAt).length,
      publishedIndividual: published.filter(({ externalId }) => externalId).length,
      shared: shared.filter(({ externalId }) => externalId).length,
      historicalIndividual: published.filter(({ contactFreshness }) => contactFreshness === 'historical_recheck_required').length,
      queuedFounders: queue.filter(({ exhaustive, tasks }) => !exhaustive && tasks.length).length,
      queueReviewEntries: reviews.filter(({ key }) => key.startsWith('v3-queue:')).length,
      dns: { historyCount: dnsHistory.length, lastSuppliedAttempt: dnsHistory[0]?.checkedAt ?? null,
        targetDomains: retryDomains.size, retriedDomains: retriedDomains.size,
        validDomains: [...retriedDomains.values()].filter(({ domainStatus }) => domainStatus === 'valid').length },
      packCost, researchScope,
    } : null,
    industries: Object.entries(companies.reduce<Record<string, number>>((total, row) => {
      total[row.sector] = (total[row.sector] ?? 0) + 1
      return total
    }, {})).sort(([a], [b]) => a.localeCompare(b)).map(([name, count]) => ({ name, count })),
    sources: { records: sources.length, urls: new Set(sources.map(({ url }) => url)).size,
      companiesCovered: new Set(sources.map(({ companyId }) => companyId)).size,
      foundersCovered: new Set(sources.flatMap(({ founderId }) => founderId ?? [])).size },
    missing: {
      companyWebsites: companies.filter(({ websiteUrl, domain }) => !websiteUrl && !domain).length,
      locations: companies.filter(({ location }) => !location).length,
      backgrounds: founders.filter(({ background }) => !background).length,
      professionalProfiles: founders.filter(({ profileUrl }) => !profileUrl).length,
      independentlyConfirmedRoles: founders.filter(({ roleConfirmed }) => !roleConfirmed).length,
    },
    contacts: { publishedIndividual: published.length, shared: shared.length, inferred: inferred.length,
      foundersWithoutIndividual: founders.length - foundersWithAddress.size,
      validDomains: [...latestDomain.values()].filter((status) => status === 'valid').length,
      invalidDomains: [...latestDomain.values()].filter((status) => status === 'invalid').length,
      unknownDomains: hasAddress - [...latestDomain.values()].filter((status) => status !== 'unknown').length,
      checkedAddresses: latestDomain.size,
      independentlyVerified: [...latestMailbox.values()].filter((status) => status === 'independently_verified').length,
      rejected: [...latestMailbox.values()].filter((status) => status === 'rejected_with_evidence').length,
      mailboxUnknown: hasAddress - latestMailbox.size,
      duplicateAddresses: duplicates(contacts.flatMap(({ address }) => address ? normalizedAddress(address)?.address ?? [] : [])),
    },
    integrity: {
      duplicateCompanyDomains: duplicates(companies.flatMap(({ domain }) => domain ?? [])),
      duplicateFounderIdentities: duplicates(founders.map(({ companyId, name }) => `${companyId}:${normalise(name)}`)),
      invalidContactRelationships: mismatches,
      conflictingRoles,
      identityConflicts: founders.flatMap(({ id, name, researchNote }) => researchNote ? [{ id, name, note: researchNote }] : []),
    },
    verifiedAt: latest(checks.map(({ checkedAt }) => checkedAt)),
    researchAt: latest([...companies.map(({ reviewedAt }) => reviewedAt), ...founders.map(({ reviewedAt }) => reviewedAt),
      ...reviews.map(({ checkedAt }) => checkedAt), ...contacts.map(({ discoveredAt }) => discoveredAt)]),
    research: {
      reviewedContactAttempts: new Set(reviews.map(({ key }) => key)).size,
      ...effort, recordedSeconds, timedFounders,
      observedIndividualFound: effort.observations.reduce((total, row) => total + row.publishedIndividualFound, 0),
      focusedLabourPerThousand: timedFounders ? Math.round(recordedSeconds / timedFounders / 3600 * 1000 * effort.hourlyInr) : null,
      planningLabourPerThousand: effort.planningMinutes.map((minutes) => Math.round(minutes / 60 * 1000 * effort.hourlyInr)),
    },
  }
}

if (process.argv[1]?.replace(/\\/g, '/').match(/\/quality\.(ts|js)$/)) {
  const { PrismaClient } = await import('@prisma/client')
  const db = new PrismaClient()
  try { console.log(JSON.stringify(await directoryQuality(db), null, 2)) } finally { await db.$disconnect() }
}
