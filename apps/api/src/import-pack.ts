import { readFile } from 'node:fs/promises'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { emailAddress } from './config.ts'
import { normalise } from './matching.ts'
import { packData, reference } from './reference.ts'

const id = z.string().regex(/^[A-Za-z0-9-]{1,120}$/)
const text = z.string().trim().min(1).max(2000)
const website = z.url({ protocol: /^https?$/ })
const url = z.url({ protocol: /^https$/ })
const day = z.iso.date()
const publication = z.string().regex(/^\d{4}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?$/)
const discoveryStatus = z.enum(['publicly_listed', 'inferred_pattern', 'not_found_in_reviewed_sources'])
const company = z.object({
  id, name: text, website_url: website.nullable(), city: text.nullable(), india_connection: text, industry: text,
  description: text, source_ids: z.array(id).min(1), technical_relevance_tags: z.array(text),
  technical_tags_basis: text, hiring_status: z.literal('unknown'), careers_url: website.nullable(), stage: text.nullable(), reviewed_at: day,
}).strict()
const founder = z.object({
  id, startup_id: id, name: text, role_as_reported: text, current_role_independently_confirmed: z.boolean(),
  professional_background: text.nullable(), profile_url: website.nullable(), source_ids: z.array(id).min(1), reviewed_at: day,
  background_evidence_status: z.enum(['source_reported', 'unavailable']),
  role_source_reviewed_at: day.nullish(), research_note: text.nullish(),
}).strict()
const contact = z.object({
  id, startup_id: id, founder_id: id.nullable(), email: emailAddress.nullable(), contact_type: text,
  discovery_status: discoveryStatus,
  syntax_status: z.enum(['not_checked', 'valid_format']), dns_status: z.enum(['not_checked', 'dns_error']),
  mailbox_status: z.literal('not_checked'), source_id: id.nullable(), checked_at: z.iso.datetime().nullable(), send_allowed: z.literal(false),
  notes: text.nullish(), source_context: text.nullish(), source_published_at: publication.nullish(), source_reviewed_at: day.nullish(),
  contact_freshness: z.enum(['historical_recheck_required', 'not_rechecked_in_this_pass', 'publication_found_date_unknown']).nullish(),
  company_domain_association: text.nullish(), dns_detail: text.nullish(),
}).strict()
const source = z.object({
  id, entity_type: z.enum(['startup', 'founder', 'contact']), entity_id: id, url,
  accessed_at: day, fields: z.array(text).min(1), status: text,
  source_type: text, evidence_summary: text.nullish(), published_at: publication.nullish(),
}).strict()
const fact = z.object({
  id, founder_id: id, kind: z.enum(['prior_company', 'institution', 'education_field', 'professional_skill']),
  value: text, normalized_value: text, source_id: id, evidence_status: z.literal('source_reported'),
  eligible_for_shared_background_after_review: z.boolean(), notes: text.nullable(),
}).strict()
const task = z.object({
  founder_id: id, startup_id: id,
  tasks: z.array(z.enum(['research_public_professional_contact', 'confirm_current_role', 'research_background',
    'recheck_contact_publication_freshness', 'retry_domain_dns', 'resolve_identity_conflict'])),
  contact_state: discoveryStatus, completed_exhaustive_research: z.boolean(), elapsed_seconds: z.int().nonnegative().nullable(),
}).strict()
const dns = z.object({
  domain: z.hostname(), status: z.literal('dns_error'), detail: text, checked_at: z.iso.datetime(), mailbox_status: z.literal('not_checked'),
}).strict()
const researchLogSchema = z.object({
  date: day, scope: text, no_guessed_addresses: z.literal(true), no_messages_sent: z.literal(true),
  records: z.array(z.object({
    founder_id: id, method: text, source_url: url, result: z.literal('publicly_listed'), source_context: text,
    source_published_at: publication.nullable(), elapsed_seconds: z.int().nonnegative().nullable(),
  }).strict()),
}).strict()
const v3ReviewSchema = z.object({
  checkedAt: day,
  matchReviews: z.array(z.object({ factId: id, value: text, url }).strict()),
  queueReviews: z.array(z.object({ founder: id, url, method: text, outcome: text }).strict()),
}).strict()
const costSchema = z.object({
  research_snapshot: day, direct_paid_tool_fees_inr: z.number().nonnegative(),
  human_research_minutes_measured: z.number().nonnegative().nullable(), sample: text, limitations: text,
  illustrative_scenarios: z.array(z.object({
    minutes_per_founder: z.number().positive(), hourly_rate_inr: z.number().nonnegative(), hours: z.number().positive(),
    labour_cost_inr: z.number().nonnegative(), tool_fees_inr_assumed: z.number().nonnegative(),
  }).strict()).min(1),
}).passthrough()
const qualitySchema = z.object({
  version: z.literal('3.0'), research_snapshot: day, startups: z.int().positive(), founders: z.int().positive(),
  source_records: z.int().positive(), founders_with_background: z.int().nonnegative(), structured_founder_facts: z.int().nonnegative(),
  application_tests_executed: z.boolean(), database_import_executed: z.boolean(), research_scope: text,
}).passthrough()
const enrichment = z.object({
  companies: z.array(z.object({ id, website, city: text, india: text, url }).strict()),
  contacts: z.array(z.object({ id, company: id, founder: id.optional(), address: emailAddress, type: text, url }).strict()),
  reviews: z.array(z.object({ founders: z.array(id).min(1), url, outcome: text }).strict()),
  checkedAt: day,
}).strict()

async function load<T>(location: URL, schema: z.ZodType<T>) {
  return schema.parse(JSON.parse(await readFile(location, 'utf8')))
}

function indexed<T extends { id: string }>(records: T[]) {
  const result = new Map(records.map((record) => [record.id, record]))
  if (result.size !== records.length) throw new Error('Duplicate directory source ID.')
  return result
}

export const canonicalDomain = (value: string | null) => value ? new URL(value).hostname.replace(/^www\./, '').toLowerCase() : null

export async function readPack() {
  const [companies, founders, contacts, sources, research, facts, queue, dnsHistory, dnsAttempt, researchLog, v3Review, cost, quality] = await Promise.all([
    load(new URL('startups.json', packData), z.array(company).min(1)),
    load(new URL('founders.json', packData), z.array(founder).min(1)),
    load(new URL('founder_contacts.json', packData), z.array(contact)),
    load(new URL('data_sources.json', packData), z.array(source).min(1)),
    load(new URL('../../../data/pack-research.json', import.meta.url), enrichment),
    load(new URL('founder_facts.json', packData), z.array(fact)),
    load(new URL('research_queue.json', packData), z.array(task)),
    load(new URL('dns_verification_history.json', packData), z.array(dns)),
    load(new URL('dns_attempt_report.json', packData), z.array(dns)),
    load(new URL('contact_research_log.json', packData), researchLogSchema),
    load(new URL('../../../data/v3-research.json', import.meta.url), v3ReviewSchema),
    load(new URL('research_cost_report.json', packData), costSchema),
    load(new URL('quality_report.json', packData), qualitySchema),
  ])
  const org = indexed(companies)
  const people = indexed(founders)
  const routes = indexed(contacts)
  const factsById = indexed(facts)
  const evidence = indexed(sources)
  const reviews = indexed(research.companies)
  const companyDomains = companies.flatMap((record) => canonicalDomain(reviews.get(record.id)?.website ?? record.website_url) ?? [])
  if (companyDomains.length !== new Set(companyDomains).size) throw new Error('Duplicate canonical domain in the pack.')
  const identities = founders.map((record) => `${record.startup_id}/${normalise(record.name)}`)
  if (identities.length !== new Set(identities).size) throw new Error('Duplicate founder identity in the pack.')
  function hasSource(sourceId: string, type: 'startup' | 'founder' | 'contact', owner: string) {
    const item = evidence.get(sourceId)
    return item?.entity_type === type && item.entity_id === owner
  }
  for (const record of companies) {
    if (!record.source_ids.every((key) => hasSource(key, 'startup', record.id))) throw new Error(`Invalid startup provenance: ${record.id}`)
  }
  for (const record of founders) {
    if (!org.has(record.startup_id) || !record.source_ids.every((key) => hasSource(key, 'founder', record.id))) throw new Error(`Invalid founder provenance: ${record.id}`)
  }
  for (const record of contacts) {
    const person = record.founder_id ? people.get(record.founder_id) : null
    if (!org.has(record.startup_id) || (record.founder_id && person?.startup_id !== record.startup_id) ||
      Boolean(record.email) !== (record.discovery_status !== 'not_found_in_reviewed_sources') ||
      (record.email && (!record.source_id || !hasSource(record.source_id, 'contact', record.id) || record.syntax_status !== 'valid_format')) ||
      (record.source_id && !hasSource(record.source_id, 'contact', record.id))) throw new Error(`Invalid contact provenance: ${record.id}`)
  }
  for (const item of sources) {
    if (!(item.entity_type === 'startup' ? org : item.entity_type === 'founder' ? people : routes).has(item.entity_id)) throw new Error(`Invalid source owner: ${item.id}`)
  }
  const personalRoutes = contacts.filter(({ founder_id }) => founder_id)
  if (new Set(personalRoutes.map(({ founder_id }) => founder_id)).size !== founders.length || personalRoutes.length !== founders.length) {
    throw new Error('Each supplied founder must have exactly one individual contact record.')
  }
  const addresses = contacts.flatMap(({ email }) => email ? [email] : [])
  if (new Set(addresses).size !== addresses.length) throw new Error('Duplicate address in the supplied dataset.')
  for (const item of facts) {
    if (!people.has(item.founder_id) || !hasSource(item.source_id, 'founder', item.founder_id)) {
      throw new Error(`Invalid structured fact provenance: ${item.id}`)
    }
  }
  if (queue.length !== founders.length || new Set(queue.map(({ founder_id }) => founder_id)).size !== founders.length ||
    queue.some((item) => people.get(item.founder_id)?.startup_id !== item.startup_id ||
      personalRoutes.find(({ founder_id }) => founder_id === item.founder_id)?.discovery_status !== item.contact_state)) {
    throw new Error('Research queue does not match supplied founders or contacts.')
  }
  if (researchLog.records.some((item) => !contacts.some((contact) => contact.founder_id === item.founder_id &&
    contact.discovery_status === item.result && contact.source_id && evidence.get(contact.source_id)?.url === item.source_url))) {
    throw new Error('A supplied contact research record is missing its publication.')
  }
  const matchReviews = new Map(v3Review.matchReviews.map((item) => [item.factId, item]))
  if (matchReviews.size !== v3Review.matchReviews.length || v3Review.matchReviews.some((item) => {
    const reviewed = factsById.get(item.factId)
    return !reviewed?.eligible_for_shared_background_after_review || reviewed.value !== item.value ||
      !['institution', 'prior_company'].includes(reviewed.kind) || evidence.get(reviewed.source_id)?.url !== item.url
  }) || v3Review.queueReviews.some((item) => !people.has(item.founder))) throw new Error('Invalid v3 research review.')
  const dnsByKey = new Map(dnsHistory.map((item) => [`${item.domain}/${item.checked_at}`, item]))
  const contactDomains = new Set(addresses.map((address) => address.split('@').at(-1)))
  if (dnsByKey.size !== dnsHistory.length || dnsAttempt.some((item) => {
    const recorded = dnsByKey.get(`${item.domain}/${item.checked_at}`)
    return !recorded || recorded.detail !== item.detail || !contactDomains.has(item.domain)
  })) throw new Error('The latest DNS attempt report does not match the historical observations.')
  if (quality.startups !== companies.length || quality.founders !== founders.length || quality.source_records !== sources.length ||
    quality.founders_with_background !== founders.filter((item) => item.professional_background).length || quality.structured_founder_facts !== facts.length) {
    throw new Error('Pack quality totals do not match the data.')
  }
  if (research.companies.some(({ id }) => !org.has(id)) || research.contacts.some(({ company, founder }) =>
    !org.has(company) || (founder && people.get(founder)?.startup_id !== company)) ||
    research.reviews.some(({ founders }) => founders.some((id) => !people.has(id)))) throw new Error('Review references an unknown pack record.')
  return { companies, founders, contacts, sources, research, org, people, routes, reviews, facts, queue, dnsHistory, dnsAttempt,
    researchLog, v3Review, matchReviews, cost, quality }
}

type Pack = Awaited<ReturnType<typeof readPack>>
export function packInventory(pack: Pack) {
  return {
    companies: pack.companies.length, founders: pack.founders.length, sources: pack.sources.length,
    foundersWithBackground: pack.founders.filter((item) => item.professional_background).length,
    facts: pack.facts.length, matchReviewedFacts: pack.matchReviews.size, queue: pack.queue.length, dnsHistory: pack.dnsHistory.length,
    contacts: pack.contacts.length, sharedAddresses: pack.contacts.filter((item) => item.email && !item.founder_id).length,
    individualAddresses: pack.contacts.filter((item) => item.email && item.founder_id).length,
    reviewedFounders: new Set(pack.research.reviews.flatMap((item) => item.founders)).size,
  }
}

export async function importPack(tx: Prisma.TransactionClient, pack: Pack) {
  const companyIds = new Map<string, string>()
  const founderIds = new Map<string, string>()
  const sourceIds = new Map<string, string>()
  for (const record of pack.companies) {
    const reviewed = pack.reviews.get(record.id)
    const websiteUrl = reviewed?.website ?? record.website_url
    const domain = canonicalDomain(websiteUrl)
    const prior = await tx.company.findUnique({ where: { externalId: record.id } }) ??
      (domain ? await tx.company.findUnique({ where: { domain } }) : null)
    if (prior?.externalId && prior.externalId !== record.id) throw new Error(`Company ID conflicts with ${record.id}.`)
    const tags = record.technical_relevance_tags.map(normalise)
    const fields = {
      externalId: record.id, domain, name: record.name, websiteUrl, careersUrl: record.careers_url, stage: record.stage,
      reviewedAt: new Date(record.reviewed_at), hiringStatus: record.hiring_status, technicalBasis: record.technical_tags_basis,
      sector: record.industry, description: record.description,
      indiaBasis: reviewed?.india ?? prior?.indiaBasis ?? record.india_connection, location: reviewed?.city ?? prior?.location ?? record.city,
      inclusionReason: prior?.inclusionReason ?? record.description,
      skills: [...new Set([...tags, ...prior?.skills ?? []])], roleTags: [...new Set([...tags, ...prior?.roleTags ?? []])],
      domains: [...new Set([normalise(record.industry), ...prior?.domains ?? []])],
    }
    const saved = prior ? await tx.company.update({ where: { id: prior.id }, data: fields }) : await tx.company.create({ data: fields })
    companyIds.set(record.id, saved.id)
  }
  for (const record of pack.founders) {
    const companyId = companyIds.get(record.startup_id)!
    const prior = await tx.founder.findUnique({ where: { externalId: record.id } }) ??
      await tx.founder.findUnique({ where: { companyId_name: { companyId, name: record.name } } })
    if (prior && (prior.companyId !== companyId || (prior.externalId && prior.externalId !== record.id))) {
      throw new Error(`Founder ID conflicts with ${record.id}.`)
    }
    const fields = {
      externalId: record.id, companyId, name: record.name, role: record.role_as_reported,
      background: record.professional_background, profileUrl: record.profile_url ?? prior?.profileUrl,
      reviewedAt: new Date(record.reviewed_at), roleConfirmed: record.current_role_independently_confirmed,
      roleSourceReviewedAt: record.role_source_reviewed_at ? new Date(record.role_source_reviewed_at) : null,
      backgroundEvidenceStatus: record.background_evidence_status, researchNote: record.research_note ?? null,
      sharedKeys: record.research_note ? [] : prior?.sharedKeys ?? [],
    }
    const saved = prior ? await tx.founder.update({ where: { id: prior.id }, data: fields }) : await tx.founder.create({ data: fields })
    founderIds.set(record.id, saved.id)
  }
  async function saveSource(key: string, values: Prisma.SourceUncheckedCreateInput) {
    const saved = await tx.source.upsert({ where: { key }, create: values, update: values })
    sourceIds.set(key, saved.id)
  }
  for (const item of pack.sources) {
    const person = item.entity_type === 'founder' ? pack.people.get(item.entity_id) : undefined
    const contact = item.entity_type === 'contact' ? pack.routes.get(item.entity_id) : undefined
    const organization = pack.org.get(person?.startup_id ?? contact?.startup_id ?? item.entity_id)!
    const key = `pack:${item.id}`
    const factKey = person ? (item.fields.some((field) => ['background', 'professional_background'].includes(field)) && person.professional_background ? 'background' : 'identity') : contact ? 'contact' : 'product'
    const factValue = person ? [person.name, person.role_as_reported, factKey === 'background' ? person.professional_background : null].filter(Boolean).join(' · ') :
      contact ? contact.email ?? contact.contact_type : organization.description
    await saveSource(key, {
      key, companyId: companyIds.get(organization.id)!, founderId: founderIds.get(person?.id ?? contact?.founder_id ?? '') ?? null,
      url: item.url, factKey, factValue: item.evidence_summary ?? factValue, checkedAt: new Date(item.accessed_at),
      supportedFields: item.fields, status: item.status, sourceType: item.source_type, evidenceSummary: item.evidence_summary ?? null,
      publishedAt: item.published_at ?? null,
    })
  }
  const reviewedAt = new Date(pack.v3Review.checkedAt)
  for (const item of pack.facts) {
    const review = pack.matchReviews.get(item.id)
    const data = {
      founderId: founderIds.get(item.founder_id)!, sourceId: sourceIds.get(`pack:${item.source_id}`)!,
      kind: item.kind, value: item.value, normalizedValue: item.normalized_value, evidenceStatus: item.evidence_status,
      eligibleForReview: item.eligible_for_shared_background_after_review, notes: item.notes,
      matchReviewedAt: review ? reviewedAt : null, matchReviewUrl: review?.url ?? null,
    }
    await tx.founderFact.upsert({ where: { externalId: item.id }, create: { externalId: item.id, ...data }, update: data })
  }
  for (const item of pack.queue) {
    const founderId = founderIds.get(item.founder_id)!
    const data = { tasks: item.tasks, contactState: item.contact_state, exhaustive: item.completed_exhaustive_research, elapsedSeconds: item.elapsed_seconds }
    await tx.founderResearchQueue.upsert({ where: { founderId }, create: { founderId, ...data }, update: data })
  }
  for (const item of pack.dnsHistory) {
    const key = { domain: item.domain, checkedAt: new Date(item.checked_at) }
    const data = { status: item.status, detail: item.detail, mailboxStatus: item.mailbox_status }
    await tx.datasetDnsObservation.upsert({ where: { domain_checkedAt: key }, create: { ...key, ...data }, update: data })
  }
  for (const item of pack.contacts) {
    const origin = item.email ? item.discovery_status === 'inferred_pattern' ? 'INFERRED' : item.founder_id ? 'PUBLISHED_FOUNDER' : 'PUBLISHED_ROLE' : 'UNAVAILABLE'
    const founderId = founderIds.get(item.founder_id ?? '') ?? null
    const existing = await tx.contactResearch.findUnique({ where: { externalId: item.id }, select: { key: true, founderId: true, companyId: true } })
    if (existing && (existing.founderId !== founderId || existing.companyId !== companyIds.get(item.startup_id))) {
      throw new Error(`Contact ID conflicts with ${item.id}.`)
    }
    const legacy = !existing && founderId ? await tx.contactResearch.findFirst({
      where: { founderId, origin: 'UNAVAILABLE', externalId: null, discoveryMethod: null,
        NOT: [{ key: { startsWith: 'pack:' } }, { key: { startsWith: 'discovery:' } }] },
      orderBy: { key: 'asc' }, select: { key: true },
    }) : null
    const publicationSource = item.source_id ? pack.sources.find((source) => source.id === item.source_id) : null
    const researchLog = pack.researchLog.records.find((entry) => entry.founder_id === item.founder_id && entry.source_url === publicationSource?.url)
    await saveContact(tx, existing?.key ?? legacy?.key ?? `pack:${item.id}`, {
      externalId: item.id, companyId: companyIds.get(item.startup_id)!, founderId, address: item.email, origin,
      sourceId: item.source_id ? sourceIds.get(`pack:${item.source_id}`) : null, contactType: item.contact_type, discoveryStatus: item.discovery_status,
      discoveryMethod: publicationSource ? researchLog?.method ?? 'supplied_source' : null,
      discoveryEvidence: item.email ? item.source_context ?? item.email : null,
      discoveredAt: publicationSource ? new Date(publicationSource.accessed_at) : null,
      sourceContext: item.source_context ?? null, sourcePublishedAt: item.source_published_at ?? publicationSource?.published_at ?? null,
      sourceReviewedAt: item.source_reviewed_at ? new Date(item.source_reviewed_at) : null,
      contactFreshness: item.contact_freshness ?? null, researchNotes: item.notes ?? null,
      associationEvidence: item.company_domain_association ?? null, dnsDetail: item.dns_detail ?? null,
      syntaxStatus: item.email ? 'valid' : 'not_applicable', domainStatus: item.dns_status === 'dns_error' ? 'dns-error' : 'unchecked',
      mailboxStatus: 'not_verified', checkedAt: item.checked_at ? new Date(item.checked_at) : null,
    })
  }
  const checkedAt = new Date(pack.research.checkedAt)
  for (const item of pack.research.companies) {
    const key = `review:${item.id}:india`
    await saveSource(key, { key, companyId: companyIds.get(item.id)!, url: item.url,
      factKey: 'india', factValue: item.india, checkedAt, supportedFields: ['website', 'location', 'india_connection'], status: 'official_source' })
  }
  for (const item of pack.research.contacts) {
    const key = `review:${item.id}`
    const companyId = companyIds.get(item.company)!
    const founderId = item.founder ? founderIds.get(item.founder) : null
    await saveSource(key, { key, companyId, founderId, url: item.url, factKey: 'contact', factValue: item.address, checkedAt,
      supportedFields: ['email', 'contact_type'], status: 'official_source' })
    await saveContact(tx, key, { companyId, founderId, address: item.address, origin: founderId ? 'PUBLISHED_FOUNDER' : 'PUBLISHED_ROLE', sourceId: sourceIds.get(key),
      contactType: item.type, discoveryStatus: 'publicly_listed', discoveryMethod: 'official_contact',
      discoveryEvidence: `Official source lists ${item.address}.`, discoveredAt: checkedAt, syntaxStatus: 'valid', domainStatus: 'unchecked',
      mailboxStatus: 'not_verified', checkedAt })
  }
  for (const review of pack.research.reviews) {
    for (const founderExternalId of review.founders) {
      const key = `${founderExternalId}:${review.url}`
      const data = { key, founderExternalId, url: review.url, outcome: review.outcome, checkedAt }
      await tx.contactReview.upsert({ where: { key }, create: data, update: data })
    }
  }
  for (const item of pack.researchLog.records) {
    const key = `v3-publication:${item.founder_id}:${item.source_url}`
    const data = { key, founderExternalId: item.founder_id, url: item.source_url, outcome: 'Published professional contact found.',
      context: item.source_context, method: item.method, publishedAt: item.source_published_at,
      elapsedSeconds: item.elapsed_seconds, checkedAt: new Date(pack.researchLog.date) }
    await tx.contactReview.upsert({ where: { key }, create: data, update: data })
  }
  for (const item of pack.v3Review.queueReviews) {
    const key = `v3-queue:${item.founder}:${item.method}:${item.url}`
    const data = { key, founderExternalId: item.founder, url: item.url, outcome: item.outcome, method: item.method, checkedAt: reviewedAt }
    await tx.contactReview.upsert({ where: { key }, create: data, update: data })
  }
  const v3References = {
    v3_pack_quality: pack.quality, v3_pack_cost: pack.cost, v3_dns_retry_domains: pack.dnsAttempt.map(({ domain }) => domain),
    v3_research_scope: { scope: pack.researchLog.scope, date: pack.researchLog.date },
  }
  for (const [key, value] of Object.entries({ ...reference, ...v3References })) {
    await tx.directoryReference.upsert({ where: { key }, create: { key, value: value as Prisma.InputJsonValue }, update: { value: value as Prisma.InputJsonValue } })
  }
}

async function saveContact(tx: Prisma.TransactionClient, key: string, contact: Omit<Prisma.ContactResearchUncheckedCreateInput, 'key'>) {
  const previous = await tx.contactResearch.findUnique({ where: { key } })
  const preserveRouting = previous?.address === contact.address && previous?.checkedAt && previous.checkedAt >= (contact.checkedAt ?? new Date(0))
  const values = { ...contact, key, sendAllowed: false, ...(preserveRouting ? { checkedAt: previous.checkedAt, domainStatus: previous.domainStatus } : {}) }
  await tx.contactResearch.upsert({ where: { key }, create: values, update: values })
}
