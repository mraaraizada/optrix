import { Router } from 'express'
import type { Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { account } from './auth.ts'
import { blankBody, conflict, missing, routeId, send } from './http.ts'
import { normalise, roleFilterTags, scoreFounder } from './matching.ts'
import { readProfile } from './profile.ts'
import { reference } from './reference.ts'
import { assessContact, normalizedAddress } from './contacts.ts'
import { founderQuery } from './validation.ts'

export const founderSelect = {
  id: true, externalId: true, name: true, role: true, background: true, sharedKeys: true, profileUrl: true, roleConfirmed: true,
  backgroundEvidenceStatus: true, roleSourceReviewedAt: true, researchNote: true,
  facts: { orderBy: { externalId: 'asc' }, include: { source: { select: { url: true, checkedAt: true, sourceType: true } } } },
  company: { include: { sources: { where: { founderId: null, factKey: { not: 'contact' } }, orderBy: { key: 'asc' } } } },
  sources: { where: { factKey: { not: 'contact' } }, orderBy: { key: 'asc' } },
} satisfies Prisma.FounderSelect

export type DirectoryFounder = Prisma.FounderGetPayload<{ select: typeof founderSelect }>
type Query = z.infer<typeof founderQuery>

export async function rankedDirectory(db: PrismaClient, userId: string, query: Query, savedOnly = false) {
  const q = query.q
  const search: Prisma.FounderWhereInput = q ? {
    OR: [
      { name: { contains: q, mode: 'insensitive' } },
      { role: { contains: q, mode: 'insensitive' } },
      { company: { name: { contains: q, mode: 'insensitive' } } },
      { company: { sector: { contains: q, mode: 'insensitive' } } },
      { company: { skills: { has: normalise(q) } } },
    ],
  } : {}
  const where: Prisma.FounderWhereInput = {
    ...search,
    company: {
      ...(query.sector ? { sector: query.sector } : {}),
      ...(query.location ? { location: query.location } : {}),
      ...(query.role ? { roleTags: { hasSome: roleFilterTags(query.role) } } : {}),
    },
    ...(savedOnly ? { saved: { some: { userId } } } : {}),
  }

  const [data, saved, row, filters] = await Promise.all([
    db.founder.findMany({ where, select: founderSelect }),
    db.savedFounder.findMany({ where: { userId }, select: { founderId: true } }),
    db.profile.findUnique({ where: { userId } }),
    db.company.findMany({ select: { sector: true, location: true, roleTags: true } }),
  ])
  const profile = readProfile(row)
  const savedIds = new Set(saved.map(({ founderId }) => founderId))
  const ranked = data.map((founder) => ({ ...founder, isSaved: savedIds.has(founder.id), match: scoreFounder(profile, founder) }))
  ranked.sort((a, b) => {
    if (query.sort === 'name') return a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
    if (query.sort === 'company') return a.company.name.localeCompare(b.company.name) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
    return b.match.score - a.match.score || a.id.localeCompare(b.id)
  })
  const after = query.cursor ? ranked.findIndex(({ id }) => id === query.cursor) : -1
  if (query.cursor && after < 0) throw conflict('The founder list changed. Start at the first page.')
  const offset = query.cursor ? after + 1 : (query.page - 1) * query.limit
  const items = ranked.slice(offset, offset + query.limit)
  return {
    items,
    nextCursor: offset + items.length < ranked.length ? items.at(-1)?.id ?? null : null,
    total: ranked.length,
    matched: ranked.filter(({ match }) => match.score > 0).length,
    hasProfile: Boolean(profile),
    page: query.page,
    pageCount: Math.ceil(ranked.length / query.limit),
    filters: {
      sectors: [...new Set(filters.map(({ sector }) => sector))].sort(),
      locations: [...new Set(filters.flatMap(({ location }) => location ? [location] : []))].sort(),
      roles: [...new Set([...reference.roles, ...filters.flatMap(({ roleTags }) => roleTags)])].sort(),
    },
  }
}

export function directory(db: PrismaClient) {
  const router = Router()
  router.get('/founders', async (req, res) => send(res, await rankedDirectory(db, account(res).id, founderQuery.parse(req.query))))

  router.get('/founders/:id', async (req, res) => {
    const id = routeId.parse(req.params.id)
    const userId = account(res).id
    const [founder, row, saved] = await Promise.all([
      db.founder.findUnique({ where: { id }, select: founderSelect }),
      db.profile.findUnique({ where: { userId } }),
      db.savedFounder.findUnique({ where: { userId_founderId: { userId, founderId: id } } }),
    ])
    if (!founder) throw missing()
    const [contact, contactReviews, researchQueue] = await Promise.all([
      db.contactResearch.findMany({
        where: { companyId: founder.company.id, OR: [{ founderId: id }, { founderId: null }] },
        include: { source: true, verifications: { take: 12, orderBy: [{ checkedAt: 'desc' }, { id: 'asc' }] },
          mailboxEvidence: { take: 12, orderBy: [{ checkedAt: 'desc' }, { id: 'asc' }] } },
        orderBy: { key: 'asc' },
      }),
      founder.externalId ? db.contactReview.findMany({ where: { founderExternalId: founder.externalId }, orderBy: { checkedAt: 'desc' } }) : [],
      db.founderResearchQueue.findUnique({ where: { founderId: id } }),
    ])
    const profile = readProfile(row)
    const hasPublishedFounder = contact.some(({ origin }) => origin === 'PUBLISHED_FOUNDER')
    const reviewedUnavailable = contact.some(({ origin, discoveryMethod }) => origin === 'UNAVAILABLE' && discoveryMethod)
    const shownContacts = contact.filter(({ origin, discoveryMethod }) =>
      origin !== 'UNAVAILABLE' || (!hasPublishedFounder && (!reviewedUnavailable || Boolean(discoveryMethod))))
    const addresses = shownContacts.flatMap(({ address }) => address ?? [])
    const domains = [...new Set(addresses.flatMap((address) => normalizedAddress(address)?.domain ?? []))]
    const [duplicates, suppliedDns] = await Promise.all([
      addresses.length ? db.contactResearch.groupBy({ by: ['address'], where: { address: { in: addresses } }, _count: true }) : [],
      domains.length ? db.datasetDnsObservation.findMany({ where: { domain: { in: domains } }, orderBy: { checkedAt: 'desc' } }) : [],
    ])
    const report = shownContacts.map(({ verifications, mailboxEvidence, ...record }) => {
      const history = verifications.filter(({ address }) => address === record.address)
      const evidence = mailboxEvidence.filter(({ address }) => address === record.address)
      const assessment = assessContact({
        ...record, company: founder.company, founder: record.founderId ? founder : null,
      }, duplicates.find(({ address }) => address === record.address)?._count ?? 0, null)
      const latestCheck = history[0]
      return {
        ...record, discoveredAt: record.discoveredAt ?? record.source?.checkedAt ?? null, history,
        suppliedDnsHistory: suppliedDns.filter(({ domain }) => domain === assessment.domain),
        checks: latestCheck?.checks ?? assessment, verificationStatus: latestCheck?.domainStatus ?? 'unknown',
        mailboxStatus: evidence[0]?.status ?? 'unknown', mailboxEvidence: evidence[0] ?? null,
      }
    })
    send(res, { ...founder, hasProfile: Boolean(profile), match: scoreFounder(profile, founder), isSaved: Boolean(saved),
      contact: report, contactReviews, researchQueue })
  })

  router.get('/startups/:id', async (req, res) => {
    const item = await db.company.findUnique({
      where: { id: routeId.parse(req.params.id) },
      include: { founders: { select: { id: true, name: true, role: true }, orderBy: { name: 'asc' } },
        sources: { where: { founderId: null, factKey: { not: 'contact' } }, orderBy: { key: 'asc' } } },
    })
    if (!item) throw missing()
    send(res, item)
  })

  router.get('/saved', async (req, res) => send(res, await rankedDirectory(db, account(res).id, founderQuery.parse(req.query), true)))
  router.route('/saved/:id').post(saveFounder).put(saveFounder)
  async function saveFounder(req: import('express').Request, res: import('express').Response) {
    blankBody.parse(req.body)
    const founderId = routeId.parse(req.params.id)
    const userId = account(res).id
    if (!await db.founder.findUnique({ where: { id: founderId }, select: { id: true } })) throw missing()
    await db.savedFounder.upsert({ where: { userId_founderId: { userId, founderId } }, update: {}, create: { userId, founderId } })
    send(res, { saved: true })
  }

  router.delete('/saved/:id', async (req, res) => {
    await db.savedFounder.deleteMany({ where: { userId: account(res).id, founderId: routeId.parse(req.params.id) } })
    send(res, { saved: false })
  })
  return router
}
