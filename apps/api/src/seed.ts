import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { emailAddress } from './config.ts'
import { applyDiscovery, discoveryManifest } from './contact-discovery.ts'
import { importPack, packInventory, readPack } from './import-pack.ts'
import { normalise } from './matching.ts'
import { reference } from './reference.ts'

const date = z.iso.date()
const text = z.string().trim().min(1).max(700)
const list = z.array(z.string().trim().min(1).max(80)).max(20)
const source = z.object({
  url: z.url({ protocol: /^https$/ }),
  factKey: z.enum(['india', 'product', 'identity', 'education', 'employment', 'background', 'contact']),
  factValue: text,
  checkedAt: date,
}).strict()
const contact = z.object({
  address: emailAddress.nullable(),
  origin: z.enum(['PUBLISHED_FOUNDER', 'PUBLISHED_ROLE', 'INFERRED', 'UNAVAILABLE']),
  syntaxStatus: z.enum(['valid', 'not_applicable']),
  domainStatus: z.enum(['unchecked', 'mx', 'implicit-address', 'null-mx', 'no-route', 'dns-error']),
  mailboxStatus: z.literal('not_verified'),
  checkedAt: date,
}).strict().refine((item) => item.origin === 'UNAVAILABLE'
  ? !item.address && item.syntaxStatus === 'not_applicable'
  : Boolean(item.address) && item.syntaxStatus === 'valid', 'Address conflicts with the contact status')

const founder = z.object({
  name: text, role: text, background: text, sharedKeys: list, sources: z.array(source).min(2), contact,
}).strict().superRefine((record, ctx) => {
  if (!record.sources.some((item) => item.factKey === 'identity' && item.factValue.includes(record.name))) {
    ctx.addIssue({ code: 'custom', message: 'Add the founder identity source' })
  }
  if (!record.sources.some((item) => item.factValue === record.background) ||
      (record.sharedKeys.length > 0 && !record.sources.some((item) => ['education', 'employment'].includes(item.factKey)))) {
    ctx.addIssue({ code: 'custom', message: 'Add a source for the founder background' })
  }
  if (record.contact.origin.startsWith('PUBLISHED') &&
      !record.sources.some((item) => item.factKey === 'contact' && item.factValue.includes(record.contact.address || ''))) {
    ctx.addIssue({ code: 'custom', message: 'Add the published contact source' })
  }
})

const company = z.object({
  domain: z.string().regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/), name: text,
  description: text, sector: text, location: text, indiaBasis: text, inclusionReason: text,
  skills: list, roleTags: list, domains: list, sources: z.array(source).min(2), founders: z.array(founder).min(1),
}).strict().superRefine((record, ctx) => {
  if (!record.sources.some((item) => item.factKey === 'product' && item.factValue === record.description) ||
      !record.sources.some((item) => item.factKey === 'india' && item.factValue === record.indiaBasis)) {
    ctx.addIssue({ code: 'custom', message: 'Company product and Indian connection need supporting sources' })
  }
  if (new Set(record.founders.map((item) => normalise(item.name))).size !== record.founders.length) {
    ctx.addIssue({ code: 'custom', message: 'Duplicate founder within a company' })
  }
})

const dataset = z.array(company).min(1).refine((rows) => new Set(rows.map(({ domain }) => domain)).size === rows.length, 'Company domains must be distinct')
const sourcePath = process.argv.find((arg) => arg.startsWith('--file='))?.slice('--file='.length)
const records = dataset.parse(JSON.parse(await readFile(sourcePath
  ? resolve(process.env.INIT_CWD || process.cwd(), sourcePath)
  : new URL('../../../data/founders.json', import.meta.url), 'utf8')))
const pack = sourcePath ? null : await readPack()
const followUp = pack ? discoveryManifest.parse(JSON.parse(await readFile(new URL('../../../data/contact-discovery.json', import.meta.url), 'utf8'))) : null
const founders = records.flatMap((item) => item.founders)
const evidence = records.flatMap((item) => [...item.sources, ...item.founders.flatMap((person) => person.sources)])
const inventory = {
  ...(pack ? { supplied: packInventory(pack) } : {}),
  ...(followUp ? { followUp: { reviews: followUp.contacts.length, founderFacts: followUp.founderFacts.length } } : {}),
  companies: records.length,
  founders: founders.length,
  evidenceRecords: evidence.length,
  distinctSources: new Set(evidence.map(({ url }) => url)).size,
  contactOrigins: Object.fromEntries(['PUBLISHED_FOUNDER', 'PUBLISHED_ROLE', 'INFERRED', 'UNAVAILABLE'].map((origin) =>
    [origin, founders.filter((item) => item.contact.origin === origin).length])),
}

if (process.argv.includes('--audit')) {
  console.log(JSON.stringify(inventory, null, 2))
} else {
  const { PrismaClient } = await import('@prisma/client')
  const db = new PrismaClient()
  try {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(528403519, 3)`
      for (const record of records) await importCurated(tx, record)
      if (pack) await importPack(tx, pack)
      if (followUp) await applyDiscovery(tx, followUp)
    }, { timeout: 180_000, maxWait: 30_000 })
    const [companies, founders, evidenceRecords, contacts, sharedAddresses, individualAddresses, reviewRecords] = await Promise.all([
      db.company.count(), db.founder.count(), db.source.count(), db.contactResearch.count(),
      db.contactResearch.count({ where: { origin: 'PUBLISHED_ROLE' } }),
      db.contactResearch.count({ where: { origin: 'PUBLISHED_FOUNDER' } }),
      db.contactReview.count(),
    ])
    console.log(JSON.stringify({ ...inventory, persisted: { companies, founders, evidenceRecords, contacts, sharedAddresses, individualAddresses, reviewRecords } }, null, 2))
  } finally {
    await db.$disconnect()
  }
}

async function importCurated(tx: Prisma.TransactionClient, record: z.infer<typeof company>) {
  const { sources, founders, ...fields } = record
  fields.sector = reference.industries.find((name) => normalise(name) === normalise(fields.sector)) ?? fields.sector
  fields.skills = fields.skills.map(normalise)
  fields.roleTags = fields.roleTags.map(normalise)
  fields.domains = fields.domains.map(normalise)
  const saved = await tx.company.upsert({ where: { domain: fields.domain }, update: fields, create: fields })
  for (const [index, item] of sources.entries()) {
    const key = `${saved.domain}:${item.factKey}:${index}`
    const values = { ...item, checkedAt: new Date(item.checkedAt), companyId: saved.id }
    await tx.source.upsert({ where: { key }, create: { key, ...values }, update: values })
  }
  for (const person of founders) {
    const { sources: personalSources, contact, ...bio } = person
    const values = { ...bio, companyId: saved.id }
    const identity = { companyId: saved.id, name: person.name }
    const savedFounder = await tx.founder.upsert({ where: { companyId_name: identity }, update: values, create: values })
    let sourceId: string | undefined
    for (const [index, item] of personalSources.entries()) {
      const key = `${saved.domain}:${normalise(person.name)}:${item.factKey}:${index}`
      const source = { ...item, checkedAt: new Date(item.checkedAt), companyId: saved.id, founderId: savedFounder.id }
      const savedSource = await tx.source.upsert({ where: { key }, create: { key, ...source }, update: source })
      if (item.factKey === 'contact') sourceId = savedSource.id
    }
    const key = `${saved.domain}:${normalise(person.name)}:contact`
    const previous = await tx.contactResearch.findUnique({ where: { key } })
    if (previous?.externalId) continue // The supplied importer owns this stable contact row.
    const checkedAt = new Date(contact.checkedAt)
    const preserveRouting = previous?.checkedAt && previous.address === contact.address &&
      previous.domainStatus !== 'unchecked' && previous.checkedAt >= checkedAt
    const contactRecord = {
      ...contact, sourceId: sourceId || null, founderId: contact.origin === 'PUBLISHED_ROLE' ? null : savedFounder.id, companyId: saved.id,
      domainStatus: preserveRouting ? previous.domainStatus : contact.domainStatus,
      checkedAt: preserveRouting ? previous.checkedAt : checkedAt,
    }
    await tx.contactResearch.upsert({ where: { key }, create: { key, ...contactRecord }, update: contactRecord })
  }
}
