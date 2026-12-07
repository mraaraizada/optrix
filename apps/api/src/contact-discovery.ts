import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { normalizedAddress, onDomain, patternAddress } from './contacts.ts'
import { normalise } from './matching.ts'

const text = z.string().trim().min(1).max(600)
const url = z.url({ protocol: /^https$/ })
const key = z.string().regex(/^[a-z0-9][a-z0-9.-]{1,100}$/i)
const method = z.enum(['official_team', 'official_contact', 'founder_website', 'official_announcement', 'press_interview', 'startup_directory'])
const lookup = { company: key, founder: text }
const base = { key, company: key, url, statement: text, reviewedAt: z.iso.date(), method }
const contact = z.discriminatedUnion('kind', [
  z.object({ ...base, kind: z.literal('published_individual'), founder: text, address: text, use: text }).strict(),
  z.object({ ...base, kind: z.literal('published_shared'), address: text, use: text }).strict(),
  z.object({ ...base, kind: z.literal('documented_pattern'), founder: text,
    format: z.enum(['first.last', 'first', 'firstinitiallast', 'firstlast']) }).strict(),
  z.object({ ...base, kind: z.literal('unavailable'), founder: text }).strict(),
])
const founderFact = z.object({
  ...lookup, key, url, reviewedAt: z.iso.date(),
  kind: z.enum(['role', 'education', 'employment', 'background', 'profile']),
  value: text, institutionOrEmployer: text.optional(),
}).strict().refine((fact) => ['education', 'employment'].includes(fact.kind) === Boolean(fact.institutionOrEmployer))
const mailbox = z.object({
  contactKey: z.string().regex(/^[\w .:-]{1,180}$/), address: text, url, reviewedAt: z.iso.date(),
  finding: text, status: z.enum(['independently_verified', 'rejected_with_evidence']),
}).strict()

export const discoveryManifest = z.object({
  contacts: z.array(contact).max(250).default([]),
  founderFacts: z.array(founderFact).max(250).default([]),
  mailboxEvidence: z.array(mailbox).max(250).default([]),
}).strict().superRefine((manifest, context) => {
  const keys = [...manifest.contacts, ...manifest.founderFacts].map(({ key }) => key)
  if (new Set(keys).size !== keys.length) context.addIssue({ code: 'custom', message: 'Discovery and fact keys must be unique.' })
})

export async function applyDiscovery(tx: Prisma.TransactionClient, manifest: z.infer<typeof discoveryManifest>) {
    async function findCompany(identity: string) {
      const company = await tx.company.findFirst({ where: { OR: [{ externalId: identity }, { domain: identity }] } })
      if (!company) throw new Error(`Unknown company ${identity}`)
      return company
    }
    async function findFounder(companyId: string, identity: string) {
      const founder = await tx.founder.findFirst({
        where: { companyId, OR: [{ externalId: identity }, { name: { equals: identity, mode: 'insensitive' } }] },
      })
      if (!founder) throw new Error(`Founder ${identity} does not belong to the company.`)
      return founder
    }
    for (const entry of manifest.contacts) {
      const company = await findCompany(entry.company)
      await tx.$queryRaw`SELECT id FROM "Company" WHERE id = ${company.id}::uuid FOR UPDATE`
      const founder = 'founder' in entry ? await findFounder(company.id, entry.founder) : null
      const inferred = entry.kind === 'documented_pattern'
      const address = inferred && company.domain && founder ? patternAddress(founder.name, company.domain, entry.format) :
        'address' in entry ? normalizedAddress(entry.address)?.address ?? null : null
      if (!address && entry.kind !== 'unavailable') throw new Error(`Invalid address or ambiguous founder name in ${entry.key}.`)
      if (inferred && company.domain && !onDomain(new URL(entry.url).hostname, company.domain)) {
        throw new Error(`An inferred address requires a company-published convention in ${entry.key}.`)
      }
      if (address && !inferred && !entry.statement.toLowerCase().includes(address)) {
        throw new Error(`Published evidence must identify the full address for ${entry.key}.`)
      }
      const contactKey = `discovery:${entry.key}`
      const duplicate = address ? await tx.contactResearch.findFirst({
        where: { address, companyId: company.id, NOT: { key: contactKey } }, select: { id: true },
      }) : null
      if (duplicate) throw new Error(`Address already recorded for this company in ${entry.key}.`)
      const reviewedAt = new Date(entry.reviewedAt)
      const evidence = {
        key: `${contactKey}:source`, companyId: company.id, founderId: founder?.id ?? null,
        url: entry.url, factKey: 'contact', factValue: entry.statement, supportedFields: ['contact_discovery'],
        checkedAt: reviewedAt, status: 'operator_reviewed',
      }
      const source = await tx.source.upsert({ where: { key: evidence.key }, create: evidence, update: evidence })
      const existing = await tx.contactResearch.findUnique({ where: { key: contactKey } })
      if (existing && (existing.companyId !== company.id || existing.founderId !== (founder?.id ?? null))) {
        throw new Error(`Discovery key ${entry.key} has a different existing owner.`)
      }
      const origin = entry.kind === 'published_individual' ? 'PUBLISHED_FOUNDER' : entry.kind === 'published_shared' ? 'PUBLISHED_ROLE' :
        inferred ? 'INFERRED' : 'UNAVAILABLE'
      const values = {
        key: contactKey, companyId: company.id, founderId: founder?.id ?? null, address, origin, sourceId: source.id,
        discoveryMethod: inferred ? 'documented_pattern' : entry.method, discoveryEvidence: entry.statement, discoveredAt: reviewedAt,
        patternFormat: inferred ? entry.format : null, contactType: 'use' in entry ? entry.use : 'individual_professional',
        discoveryStatus: entry.kind === 'unavailable' ? 'not_found_in_reviewed_sources' : inferred ? 'inferred_pattern' : 'publicly_listed',
        syntaxStatus: address ? 'valid' : 'not_applicable', sendAllowed: false,
      } as const
      const resetChecks = { domainStatus: 'unchecked', checkedAt: null, mailboxStatus: 'not_verified' }
      await tx.contactResearch.upsert({
        where: { key: contactKey }, create: { ...values, ...resetChecks },
        update: existing?.address === address ? values : { ...values, ...resetChecks },
      })
    }
    for (const fact of manifest.founderFacts) {
      const company = await findCompany(fact.company)
      const person = await findFounder(company.id, fact.founder)
      const checkedAt = new Date(fact.reviewedAt)
      const values = {
        key: `discovery:fact:${fact.key}`, companyId: company.id, founderId: person.id, url: fact.url,
        factKey: fact.kind, factValue: fact.value, supportedFields: [
          fact.kind, ...(fact.institutionOrEmployer ? [`background:${normalise(fact.institutionOrEmployer)}`] : []),
        ], checkedAt, status: 'operator_reviewed',
      }
      await tx.source.upsert({ where: { key: values.key }, create: values, update: values })
      await tx.founder.update({ where: { id: person.id }, data: {
        ...(fact.kind === 'role' ? { role: fact.value } : {}),
        ...(fact.kind === 'background' ? { background: fact.value } : {}),
        ...(fact.kind === 'profile' ? { profileUrl: fact.url } : {}),
        ...(fact.institutionOrEmployer ? { sharedKeys: [...new Set([...person.sharedKeys, normalise(fact.institutionOrEmployer)])] } : {}),
        reviewedAt: person.reviewedAt && person.reviewedAt > checkedAt ? person.reviewedAt : checkedAt,
      } })
    }
    for (const entry of manifest.mailboxEvidence) {
      const contactKey = entry.contactKey.includes(':') ? entry.contactKey : `discovery:${entry.contactKey}`
      const saved = await tx.contactResearch.findFirst({ where: { OR: [{ key: contactKey }, { externalId: entry.contactKey }] } })
      const address = normalizedAddress(entry.address)?.address
      if (!saved || !address || saved.address !== address) throw new Error('Mailbox evidence must match a recorded address.')
      const identity = { contactId: saved.id, address, url: entry.url, checkedAt: new Date(entry.reviewedAt) }
      await tx.contactMailboxEvidence.upsert({ where: { contactId_address_url_checkedAt: identity },
        create: { ...identity, status: entry.status, finding: entry.finding }, update: { status: entry.status, finding: entry.finding } })
    }
}

if (process.argv[1]?.replace(/\\/g, '/').match(/\/contact-discovery\.(ts|js)$/)) {
  const file = process.argv.find((value) => value.startsWith('--file='))?.slice(7)
  if (!file) throw new Error('Pass --file=PATH to a reviewed discovery manifest.')
  const manifest = discoveryManifest.parse(JSON.parse(await readFile(resolve(process.env.INIT_CWD || process.cwd(), file), 'utf8')))
  if (process.argv.includes('--apply')) {
    const { PrismaClient } = await import('@prisma/client')
    const db = new PrismaClient()
    try { await db.$transaction((tx) => applyDiscovery(tx, manifest), { timeout: 60_000 }) } finally { await db.$disconnect() }
  }
  console.log(JSON.stringify({ applied: process.argv.includes('--apply'),
    contactRecords: manifest.contacts.length, founderFacts: manifest.founderFacts.length, mailboxEvidence: manifest.mailboxEvidence.length }, null, 2))
}
