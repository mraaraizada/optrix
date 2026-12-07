import { Resolver } from 'node:dns/promises'
import { domainToASCII } from 'node:url'
import type { PrismaClient } from '@prisma/client'
import { emailAddress } from './config.ts'

const disposableDomains = ['10minutemail.com', 'guerrillamail.com', 'mailinator.com', 'temp-mail.org', 'yopmail.com']
const roleNames = new Set(['admin', 'careers', 'contact', 'founders', 'hello', 'help', 'hr', 'info', 'jobs', 'media', 'office', 'press', 'sales', 'support', 'team', 'work'])
const formats = ['first.last', 'first', 'firstinitiallast', 'firstlast'] as const
export type Pattern = typeof formats[number]

export function normalizedDomain(value: string) {
  const domain = domainToASCII(value.trim().replace(/\.$/, '')).toLowerCase()
  const labels = domain.split('.')
  return domain.length <= 253 && labels.length >= 2 && labels.every((label) =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ? domain : null
}

export function normalizedAddress(value: string) {
  const candidate = value.trim()
  if (/\s/.test(candidate)) return null
  const at = candidate.lastIndexOf('@')
  if (at < 1) return null
  const domain = normalizedDomain(candidate.slice(at + 1))
  if (!domain) return null
  const local = candidate.slice(0, at).toLowerCase()
  const parsed = emailAddress.safeParse(`${local}@${domain}`)
  return parsed.success && local.length <= 64 ? { address: parsed.data, local, domain } : null
}

export function onDomain(domain: string, base: string) {
  return domain === base || domain.endsWith(`.${base}`)
}

export function patternAddress(name: string, domain: string, format: Pattern) {
  const parts = name.normalize('NFKD').replace(/\p{M}/gu, '').trim().toLowerCase().split(/\s+/)
  if (parts.length !== 2 || parts.some((part) => !/^[a-z]+$/.test(part))) return null
  const [first, last] = parts
  const local = { 'first.last': `${first}.${last}`, first, firstinitiallast: `${first[0]}${last}`, firstlast: first + last }[format]
  return normalizedAddress(`${local}@${domain}`)?.address ?? null
}

type Dns = Pick<Resolver, 'resolveMx' | 'resolve4' | 'resolve6' | 'resolveNs'>
type Probe<T> = { state: 'found' | 'absent' | 'unknown'; values: T[]; code: string | null }
async function probe<T>(query: () => Promise<T[]>): Promise<Probe<T>> {
  try {
    const values = await query()
    return { state: values.length ? 'found' : 'absent', values, code: null }
  } catch (error) {
    const raw = (error as { code?: string } | null)?.code ?? 'UNKNOWN'
    const code = /^[A-Z_]{1,30}$/.test(raw) ? raw : 'UNKNOWN'
    return { state: ['ENODATA', 'ENOTFOUND'].includes(code) ? 'absent' : 'unknown', values: [], code }
  }
}

type Routing = 'mx' | 'implicit-address' | 'null-mx' | 'no-route' | 'dns-error' | 'invalid-mx' | 'nxdomain'
type DomainResult = {
  status: 'valid' | 'invalid' | 'unknown'
  existence: 'exists' | 'absent' | 'unknown'
  routing: Routing
  mx: Probe<{ exchange: string; priority: number }>
  a: Probe<string> | null
  aaaa: Probe<string> | null
  ns: Probe<string> | null
}

export async function inspectDomain(domain: string, dns: Dns = new Resolver({ timeout: 2000, tries: 1 })): Promise<DomainResult> {
  const mx = await probe(() => dns.resolveMx(domain))
  const nullRecords = mx.values.filter(({ exchange }) => ['', '.'].includes(exchange))
  const domainWithMx = { existence: 'exists' as const, mx, a: null, aaaa: null, ns: null }
  if (nullRecords.length) {
    const isNull = mx.values.length === 1 && nullRecords[0].priority === 0
    return { ...domainWithMx, status: 'invalid', routing: isNull ? 'null-mx' : 'invalid-mx' }
  }
  if (mx.state === 'found') return { ...domainWithMx, status: 'valid', routing: 'mx' }
  const [a, aaaa, ns] = await Promise.all([
    probe(() => dns.resolve4(domain)), probe(() => dns.resolve6(domain)), probe(() => dns.resolveNs(domain)),
  ])
  const exists = [a, aaaa, ns].some((item) => item.state === 'found')
  const absent = [mx, a, aaaa, ns].every((item) => item.code === 'ENOTFOUND')
  const inputs = { mx, a, aaaa, ns, existence: exists ? 'exists' as const : absent ? 'absent' as const : 'unknown' as const }
  if (absent) return { ...inputs, status: 'invalid', routing: 'nxdomain' }
  if (mx.state === 'absent' && (a.state === 'found' || aaaa.state === 'found')) {
    return { ...inputs, status: 'valid', routing: 'implicit-address' }
  }
  if ([mx, a, aaaa, ns].some((item) => item.state === 'unknown')) return { ...inputs, status: 'unknown', routing: 'dns-error' }
  return { ...inputs, status: 'invalid', routing: 'no-route' }
}

export type ContactForCheck = {
  address: string | null
  origin: string
  patternFormat: string | null
  discoveryMethod: string | null
  company: { domain: string | null }
  founder: { name: string } | null
  source: { url: string; status: string } | null
}

export function assessContact(contact: ContactForCheck, duplicateCount: number, dns: DomainResult | null) {
  const normalized = contact.address ? normalizedAddress(contact.address) : null
  const domain = normalized?.domain ?? null
  const company = contact.company.domain ? normalizedDomain(contact.company.domain) : null
  const source = contact.source ? normalizedDomain(new URL(contact.source.url).hostname) : null
  const pattern = formats.find((value) => contact.patternFormat === value)
  const expected = pattern && company && contact.founder ? patternAddress(contact.founder.name, company, pattern) : null
  const sourceClass = !source ? 'unavailable' : company && onDomain(source, company) ? 'company_domain' :
    onDomain(source, 'ycombinator.com') ? 'startup_directory' : contact.discoveryMethod ?? 'supplied_source'
  return {
    normalizedAddress: normalized?.address ?? null,
    domain,
    syntax: contact.address ? (normalized ? 'valid' : 'invalid') : 'unavailable',
    roleBased: normalized ? roleNames.has(normalized.local.split(/[.+_-]/)[0]) : null,
    disposableDomain: domain ? (disposableDomains.some((value) => onDomain(domain, value)) ? 'listed' : 'not_listed') : 'unknown',
    duplicateCount,
    companyAssociation: domain && company ? (onDomain(domain, company) ? 'aligned' : 'different_domain') : 'unknown',
    pattern: pattern ? { format: pattern, outcome: expected && normalized ? (expected === normalized.address ? 'matches' : 'differs') : 'unknown' } : null,
    sourceClass,
    dns,
  }
}

export async function verifyContacts(db: PrismaClient, dns: Dns = new Resolver({ timeout: 2000, tries: 1 })) {
  const records = await db.contactResearch.findMany({
    where: { address: { not: null } },
    include: { company: { select: { domain: true } }, founder: { select: { name: true } }, source: { select: { url: true, status: true } } },
  })
  const addresses = records.flatMap(({ address }) => address ? normalizedAddress(address)?.address ?? [] : [])
  const perDomain = new Map<string, DomainResult>()
  const results = []
  for (const contact of records) {
    if (!contact.address) continue
    const item = normalizedAddress(contact.address)
    if (item && !perDomain.has(item.domain)) perDomain.set(item.domain, await inspectDomain(item.domain, dns))
    const count = item ? addresses.filter((value) => value === item.address).length : 0
    const checks = assessContact(contact, count, item ? perDomain.get(item.domain) ?? null : null)
    const domainStatus = checks.dns?.status ?? (checks.syntax === 'invalid' ? 'invalid' : 'unknown')
    const checkedAt = new Date()
    await db.$transaction(async (tx) => {
      const current = await tx.contactResearch.updateMany({
        where: { id: contact.id, address: contact.address, OR: [{ checkedAt: null }, { checkedAt: { lte: checkedAt } }] },
        data: { checkedAt, domainStatus: checks.dns?.routing ?? 'unchecked', syntaxStatus: checks.syntax },
      })
      if (current.count) await tx.contactVerification.create({ data: { contactId: contact.id, address: contact.address!, checks, domainStatus, checkedAt } })
    })
    results.push({ domain: checks.domain, domainStatus, routing: checks.dns?.routing ?? null })
  }
  return results
}

if (process.argv[1]?.replace(/\\/g, '/').match(/\/contacts\.(ts|js)$/)) {
  const { PrismaClient } = await import('@prisma/client')
  const db = new PrismaClient()
  try {
    console.log(JSON.stringify(await verifyContacts(db), null, 2))
  } finally {
    await db.$disconnect()
  }
}
