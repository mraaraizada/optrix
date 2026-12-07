import { PrismaClient } from '@prisma/client'
import { applyDiscovery, discoveryManifest } from '../src/contact-discovery.ts'
import { verifyContacts } from '../src/contacts.ts'

const url = process.env.DATABASE_URL
if (!url || new URL(url).pathname !== '/startupreach_e2e') {
  throw new Error('Use an isolated, migrated PostgreSQL database named startupreach_e2e.')
}
const db = new PrismaClient()
try {
  const company = await db.company.upsert({
    where: { domain: 'browser-fixture.example.test' }, update: {},
    create: {
      domain: 'browser-fixture.example.test', name: 'Fixture Tools', sector: 'Developer tools',
      description: 'Fixture Tools makes example testing software.', indiaBasis: 'Fictional company based in Mumbai.',
      inclusionReason: 'Browser fixture.', location: 'Mumbai', skills: ['react'], roleTags: ['frontend'], domains: ['developer tools'],
    },
  })
  const founder = await db.founder.upsert({
    where: { companyId_name: { companyId: company.id, name: 'Fixture Founder' } }, update: {},
    create: { companyId: company.id, name: 'Fixture Founder', role: 'Founder', background: 'Fictional founder.', sharedKeys: [] },
  })
  const key = 'browser-fixture-product'
  await db.source.upsert({
    where: { key }, update: {},
    create: { key, companyId: company.id, url: 'https://browser-fixture.example.test/about', factKey: 'product',
      factValue: company.description, checkedAt: new Date() },
  })
  const study = await db.source.upsert({
    where: { key: 'browser-fixture-education' }, update: {},
    create: { key: 'browser-fixture-education', companyId: company.id, founderId: founder.id,
      url: 'https://browser-fixture.example.test/education', factKey: 'background',
      factValue: 'The fictional founder studied at Fixture Institute.', checkedAt: new Date() },
  })
  const externalId = 'browser-fixture-study'
  await db.founderFact.upsert({ where: { externalId }, update: {}, create: {
    externalId, founderId: founder.id, sourceId: study.id, kind: 'institution', value: 'Fixture Institute',
    normalizedValue: 'fixture institute', evidenceStatus: 'source_reported', eligibleForReview: true,
  } })
  const contactKey = 'browser-fixture-contact'
  await db.$transaction((tx) => applyDiscovery(tx, discoveryManifest.parse({ contacts: [{
    key: contactKey, company: 'browser-fixture.example.test', kind: 'published_shared',
    url: 'https://browser-fixture.example.test/support', address: 'support@browser-fixture.example.test',
    use: 'Fixture support', statement: 'The fictional support page lists support@browser-fixture.example.test.',
    method: 'official_contact', reviewedAt: '2026-12-06',
  }] })))
  const domainAttempt = { domain: 'browser-fixture.example.test', checkedAt: new Date('2026-12-05T12:00:00Z') }
  await db.datasetDnsObservation.upsert({ where: { domain_checkedAt: domainAttempt }, update: {}, create: {
    ...domainAttempt, status: 'dns_error', detail: 'ECONNREFUSED', mailboxStatus: 'not_checked',
  } })
  await db.contactResearch.update({ where: { key: `discovery:${contactKey}` }, data: {
    sourcePublishedAt: '2024-07', contactFreshness: 'historical_recheck_required',
  } })
  if (!await db.contactVerification.count({ where: { contact: { key: `discovery:${contactKey}` } } })) {
    await verifyContacts(db, {
      async resolveMx() { return [{ priority: 10, exchange: 'mx.browser-fixture.example.test' }] },
      async resolve4() { return [] }, async resolve6() { return [] }, async resolveNs() { return [] },
    } as unknown as Parameters<typeof verifyContacts>[1])
  }
  console.log('Seeded the fictional browser directory.')
} finally {
  await db.$disconnect()
}
