import { Router } from 'express'
import type { Prisma, PrismaClient } from '@prisma/client'
import type { Ai, DraftEvidence } from './ai.ts'
import { account } from './auth.ts'
import { founderSelect, rankedDirectory } from './directory.ts'
import { blankBody, conflict, HttpError, missing, routeId, send } from './http.ts'
import type { Mail } from './mail.ts'
import { backgroundEvidence, normalise, scoreFounder } from './matching.ts'
import { readProfile } from './profile.ts'
import { draftEdit, founderQuery, generateInput, historyQuery, noteInput, outreachQuery, refineInput, revisionInput, sendInput, type DraftOptions } from './validation.ts'

const founderSummary = { id: true, name: true, role: true, company: { select: { name: true, sector: true, domain: true } } } as const
const draftDetails = {
  founder: { select: founderSummary },
  revisions: { orderBy: { revision: 'desc' as const } },
  attempts: { orderBy: { createdAt: 'desc' as const }, include: { deliveryEvents: { orderBy: { observedAt: 'desc' as const } } } },
} satisfies Prisma.DraftInclude

function timestampPending() {
  return new Date(Date.now() - 120_000)
}

async function settleAbandoned(db: PrismaClient, userId: string) {
  const stale = await db.sendAttempt.findMany({
    where: { userId, status: 'PENDING', createdAt: { lt: timestampPending() } },
    include: { draft: { select: { founderId: true } } },
  })
  for (const item of stale) {
    await db.$transaction(async (tx) => {
      const changed = await tx.sendAttempt.updateMany({
        where: { id: item.id, userId, status: 'PENDING' },
        data: { status: 'UNKNOWN', errorCode: 'ATTEMPT_INTERRUPTED', completedAt: new Date() },
      })
      if (changed.count) {
        await tx.emailDeliveryEvent.create({ data: { attemptId: item.id, status: 'UNKNOWN', errorCode: 'ATTEMPT_INTERRUPTED' } })
        await tx.outreachEvent.create({ data: { userId, founderId: item.draft.founderId, draftId: item.draftId, type: 'TEST_UNKNOWN' } })
      }
    })
  }
}

async function lockDraft(tx: Prisma.TransactionClient, id: string, userId: string) {
  await tx.$queryRaw`SELECT id FROM "Draft" WHERE id = ${id}::uuid AND "userId" = ${userId}::uuid FOR UPDATE`
  const result = await tx.draft.findFirst({ where: { id, userId } })
  if (!result) throw missing()
  return result
}

function checkRevision(draft: { currentRevision: number; archivedAt: Date | null }, expected: number) {
  if (draft.archivedAt) throw conflict('Restore this archived draft before editing or testing it.')
  if (draft.currentRevision !== expected) throw conflict('This draft changed. Reload the latest revision.')
}

function serializeDraft(draft: Prisma.DraftGetPayload<{ include: typeof draftDetails }>) {
  const current = draft.revisions.find(({ revision }) => revision === draft.currentRevision)
  return { ...draft, current }
}

async function getDraft(db: PrismaClient, id: string, userId: string) {
  const found = await db.draft.findFirst({ where: { id, userId }, include: draftDetails })
  if (!found) throw missing()
  return serializeDraft(found)
}

async function generateRevision(db: PrismaClient, ai: Ai, userId: string, founderId: string, options: DraftOptions) {
  const [row, founder] = await Promise.all([
    db.profile.findUnique({ where: { userId } }),
    db.founder.findUnique({ where: { id: founderId }, select: founderSelect }),
  ])
  if (!founder) throw missing()
  const profile = readProfile(row)
  if (!profile) throw conflict('Confirm your candidate profile before creating a draft.')
  const match = scoreFounder(profile, founder)
  const technical = new Set(match.components.technical.matches.map(({ label }) => label))
  const backgroundKeys = new Set(match.components.background.matches.map(({ label }) => label))
  const matchingRoles = new Set(match.components.role.matches.map(({ label }) => label))
  const targetRoles = [...profile.preferences.roles].sort((a, b) =>
    Number(matchingRoles.has(normalise(b))) - Number(matchingRoles.has(normalise(a))))
  const ranking = (item: { kind: string; title: string; organization?: string }) => Number(item.kind === 'project') +
    Number(item.kind === 'skill' && technical.has(normalise(item.title))) * 2 +
    Number(Boolean(item.organization && backgroundKeys.has(normalise(item.organization)))) * 3
  const selectedFacts = [...profile.facts].sort((a, b) => ranking(b) - ranking(a)).slice(0, 18)
  const shared = backgroundEvidence(founder)
  function sharedClaim(sourceId: string, exact?: { kind: string; value: string }) {
    for (const row of shared) {
      if (row.sourceId !== sourceId || (exact && (row.kind !== exact.kind || row.key !== normalise(exact.value)))) continue
      const candidate = selectedFacts.find(({ kind, id, organization }) =>
        kind === row.kind && id && organization && normalise(organization) === row.key)
      if (candidate?.id && candidate.organization) return {
        kind: row.kind, organization: candidate.organization, candidateFactId: candidate.id,
      }
    }
  }

  const evidence: DraftEvidence = [
    ...selectedFacts
      .flatMap(({ id, kind, title, organization, detail, contribution }) => id ? [{
        id, kind: 'candidate' as const,
        label: ({ project: 'Project', skill: 'Skill', education: 'Education', employment: 'Experience', certification: 'Certification' })[kind],
        matched: kind === 'skill' && technical.has(normalise(title)),
        value: [title + (organization ? ` at ${organization}` : ''), contribution || detail].filter(Boolean).join('. '),
      }] : []),
    ...targetRoles.slice(0, 3).map((value, index) => ({ id: `role-${index}`, kind: 'preference' as const, label: 'Target role', value })),
    ...founder.company.sources.filter(({ factKey }) => factKey === 'product').map(({ id, factValue, url }) => ({
      id, kind: 'company' as const, label: 'Company product', value: factValue, url,
    })),
    ...founder.facts.filter(({ matchReviewedAt }) => matchReviewedAt && !founder.researchNote)
      .map<DraftEvidence[number]>(({ externalId, kind, value, normalizedValue, source, sourceId }) => {
        const education = kind === 'institution'
        const common = sharedClaim(sourceId, { kind: education ? 'education' : 'employment', value: normalizedValue })
        return { id: externalId, kind: 'founder', label: education ? 'Founder education' : 'Founder employment',
          value: education ? `${founder.name} studied at ${value}.` : `${founder.name} previously worked at ${value}.`,
          url: source.url, ...(common ? { sharedBackground: common, matched: true } : {}) }
      }),
    ...founder.sources.map<DraftEvidence[number]>(({ id, factKey, factValue, url }) => {
      const common = factKey === 'education' || factKey === 'employment' ? sharedClaim(id) : undefined
      return { id, kind: 'founder' as const, label: factKey, value: factValue, url,
        ...(common ? { sharedBackground: common, matched: true } : {}) }
    }),
  ]
  const draft = await ai.draft({ screenName: profile.displayName, founderName: founder.name, companyName: founder.company.name, evidence }, options)
  return { ...draft, evidence, profileVersion: profile.version, tone: options.tone, goal: options.goal }
}

export function outreach(db: PrismaClient, ai: Ai, mail: Mail) {
  const router = Router()

  router.get('/dashboard', async (_req, res) => {
    const userId = account(res).id
    await settleAbandoned(db, userId)
    const [founders, saved, drafts, attempts, activity, profile] = await Promise.all([
      rankedDirectory(db, userId, founderQuery.parse({ limit: 5 })),
      db.savedFounder.count({ where: { userId } }),
      db.draft.count({ where: { userId, archivedAt: null } }),
      db.sendAttempt.count({ where: { userId } }),
      db.outreachEvent.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 6, include: { founder: { select: founderSummary } } }),
      db.profile.findUnique({ where: { userId }, select: { displayName: true, version: true, confirmedAt: true } }),
    ])
    send(res, { counts: { founders: founders.total, matches: founders.matched, saved, drafts, attempts }, top: founders.items, activity, profile })
  })

  router.get(['/outreach', '/drafts'], async (req, res) => {
    const userId = account(res).id
    const { status, page } = outreachQuery.parse(req.query)
    await settleAbandoned(db, userId)
    const where: Prisma.DraftWhereInput = {
      userId,
      archivedAt: status === 'archived' ? { not: null } : null,
      ...(status === 'draft' ? { approvedRevision: null } : {}),
      ...(status === 'reviewed' ? { approvedRevision: { not: null } } : {}),
      ...(status !== status.toLowerCase() ? { attempts: { some: { status } } } : {}),
    } as Prisma.DraftWhereInput
    const [items, total, activity] = await Promise.all([
      db.draft.findMany({
        where, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], take: 12, skip: (page - 1) * 12,
        include: {
          founder: { select: founderSummary },
          revisions: { take: 1, orderBy: { revision: 'desc' }, select: { subject: true, provider: true, revision: true } },
          attempts: { take: 1, orderBy: { createdAt: 'desc' }, select: { status: true, revision: true, completedAt: true } },
        },
      }),
      db.draft.count({ where }),
      db.outreachEvent.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 25, include: { founder: { select: founderSummary } } }),
    ])
    send(res, { items, total, page, pageCount: Math.ceil(total / 12), activity })
  })

  router.get('/outreach/events', async (req, res) => {
    const userId = account(res).id
    const { event, page } = historyQuery.parse(req.query)
    await settleAbandoned(db, userId)
    const filter = {
      all: undefined, drafts: { startsWith: 'DRAFT_' }, tests: { startsWith: 'TEST_' },
      notes: { in: ['NOTE', 'REPLY_REPORTED', 'INTERVIEW_REPORTED'] },
    }[event]
    const where = { userId, type: filter }
    const [items, total] = await Promise.all([
      db.outreachEvent.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 25, skip: (page - 1) * 25, include: { founder: { select: founderSummary } } }),
      db.outreachEvent.count({ where }),
    ])
    send(res, { items, page, pageCount: Math.ceil(total / 25) })
  })
  router.post('/outreach/notes', async (req, res) => {
    const input = noteInput.parse(req.body)
    const userId = account(res).id
    if (input.draftId) {
      const found = await db.draft.findFirst({ where: { id: input.draftId, userId, founderId: input.founderId }, select: { id: true } })
      if (!found) throw missing()
    } else if (!await db.founder.findUnique({ where: { id: input.founderId }, select: { id: true } })) {
      throw missing()
    }
    send(res, await db.outreachEvent.create({ data: { userId, ...input } }), 201)
  })

  router.post('/drafts', async (req, res) => {
    const { founderId, ...options } = generateInput.parse(req.body)
    const userId = account(res).id
    const revision = await generateRevision(db, ai, userId, founderId, options)
    const created = await db.$transaction(async (tx) => {
      const draft = await tx.draft.create({ data: { userId, founderId, revisions: { create: { revision: 1, ...revision } } } })
      await tx.outreachEvent.create({ data: { userId, founderId, draftId: draft.id, type: 'DRAFT_CREATED' } })
      return draft
    })
    send(res, await getDraft(db, created.id, userId), 201)
  })

  router.get('/drafts/:id', async (req, res) => {
    const userId = account(res).id
    await settleAbandoned(db, userId)
    send(res, await getDraft(db, routeId.parse(req.params.id), userId))
  })

  router.patch('/drafts/:id', async (req, res) => {
    const input = draftEdit.parse(req.body)
    const id = routeId.parse(req.params.id)
    const userId = account(res).id
    await db.$transaction(async (tx) => {
      const draft = await lockDraft(tx, id, userId)
      checkRevision(draft, input.expectedRevision)
      const { evidence, profileVersion, goal, tone } = await tx.draftRevision.findUniqueOrThrow({
        where: { draftId_revision: { draftId: id, revision: draft.currentRevision } },
      })
      const next = draft.currentRevision + 1
      await tx.draftRevision.create({ data: {
        draftId: id, revision: next, subject: input.subject, body: input.body,
        evidence: evidence as Prisma.InputJsonValue, profileVersion, goal, tone,
        provider: 'manual', model: null, factIds: [],
      } })
      await tx.draft.update({ where: { id }, data: { currentRevision: next, approvedRevision: null, approvedAt: null } })
      await tx.outreachEvent.create({ data: { userId, founderId: draft.founderId, draftId: id, type: 'DRAFT_EDITED' } })
    })
    send(res, await getDraft(db, id, userId))
  })

  router.post('/drafts/:id/refine', async (req, res) => {
    const { expectedRevision, ...options } = refineInput.parse(req.body)
    const id = routeId.parse(req.params.id)
    const userId = account(res).id
    const draft = await getDraft(db, id, userId)
    checkRevision(draft, expectedRevision)
    const result = await generateRevision(db, ai, userId, draft.founderId, options)
    await db.$transaction(async (tx) => {
      const latest = await lockDraft(tx, id, userId)
      checkRevision(latest, expectedRevision)
      const next = latest.currentRevision + 1
      await tx.draftRevision.create({ data: { draftId: id, revision: next, ...result } })
      await tx.draft.update({ where: { id }, data: { currentRevision: next, approvedRevision: null, approvedAt: null } })
      await tx.outreachEvent.create({ data: { userId, founderId: latest.founderId, draftId: id, type: 'DRAFT_REFINED' } })
    })
    send(res, await getDraft(db, id, userId))
  })

  router.post('/drafts/:id/approve', async (req, res) => {
    const { expectedRevision } = revisionInput.parse(req.body)
    const id = routeId.parse(req.params.id)
    const userId = account(res).id
    await db.$transaction(async (tx) => {
      const draft = await lockDraft(tx, id, userId)
      checkRevision(draft, expectedRevision)
      if (draft.approvedRevision === expectedRevision) return
      const approvedAt = new Date()
      await tx.draftRevision.update({ where: { draftId_revision: { draftId: id, revision: expectedRevision } }, data: { approvedAt } })
      await tx.draft.update({ where: { id }, data: { approvedRevision: expectedRevision, approvedAt } })
      await tx.outreachEvent.create({ data: { userId, founderId: draft.founderId, draftId: id, type: 'DRAFT_APPROVED' } })
    })
    send(res, await getDraft(db, id, userId))
  })

  router.post('/drafts/:id/test', async (req, res) => {
    const { expectedRevision, idempotencyKey } = sendInput.parse(req.body)
    const id = routeId.parse(req.params.id)
    const user = account(res)
    const userId = user.id
    const destination = await mail.destination(user)
    await settleAbandoned(db, userId)
    const attempt = await db.$transaction(async (tx) => {
      const draft = await lockDraft(tx, id, userId)
      const existing = await tx.sendAttempt.findUnique({
        where: { draftId_revision: { draftId: id, revision: expectedRevision } },
      })
      if (existing) return { existing, reserved: null }
      checkRevision(draft, expectedRevision)
      if (draft.approvedRevision !== expectedRevision) throw conflict('Approve this exact revision before testing it.')
      const revision = await tx.draftRevision.findUniqueOrThrow({
        where: { draftId_revision: { draftId: id, revision: expectedRevision } },
        select: { subject: true, body: true, approvedAt: true },
      })
      if (!revision.approvedAt) throw conflict('Approve this exact revision before testing it.')
      const reservation = await tx.sendAttempt.create({ data: {
        userId, draftId: id, revision: expectedRevision, idempotencyKey, actualRecipient: destination, mode: mail.testMode,
      } })
      await tx.emailDeliveryEvent.create({ data: { attemptId: reservation.id, status: 'PENDING' } })
      await tx.outreachEvent.create({ data: { userId, founderId: draft.founderId, draftId: id, type: 'TEST_ATTEMPTED' } })
      return { existing: null, reserved: { reservation, revision, founderId: draft.founderId } }
    })
    if (!attempt.reserved) {
      send(res, attempt.existing)
      return
    }
    const { reservation, revision, founderId } = attempt.reserved
    let result
    try {
      result = await mail.sendTest(destination, revision, reservation.id)
    } catch (error) {
      result = error instanceof HttpError && error.status === 403
        ? { status: 'FAILED' as const, errorCode: 'DESTINATION_RESTRICTED' }
        : { status: 'UNKNOWN' as const, errorCode: 'TRANSPORT_UNCONFIRMED' }
    }
    const finished = await db.$transaction(async (tx) => {
      const updated = await tx.sendAttempt.update({
        where: { id: reservation.id }, data: { ...result, completedAt: new Date() },
      })
      await tx.emailDeliveryEvent.create({ data: {
        attemptId: reservation.id, status: result.status, errorCode: result.errorCode, providerEvent: result.providerEvent,
      } })
      await tx.outreachEvent.create({ data: { userId, founderId, draftId: id, type: `TEST_${result.status}` } })
      return updated
    })
    send(res, finished, 201)
  })

  router.post('/attempts/:id/status', async (req, res) => {
    blankBody.parse(req.body)
    const userId = account(res).id
    const id = routeId.parse(req.params.id)
    const attempt = await db.sendAttempt.findFirst({ where: { id, userId }, include: { draft: { select: { founderId: true } } } })
    if (!attempt) throw missing()
    if (attempt.mode !== 'resend' || !attempt.messageId) throw conflict('A Resend message ID is required to check delivery.')
    const now = new Date()
    const claim = await db.sendAttempt.updateMany({
      where: { id, userId, OR: [{ checkedAt: null }, { checkedAt: { lt: new Date(now.getTime() - 15_000) } }] },
      data: { checkedAt: now },
    })
    if (!claim.count) throw new HttpError(429, 'DELIVERY_STATUS_RATE_LIMIT', 'Wait 15 seconds between delivery checks.')
    const result = await mail.checkDelivery(attempt.messageId)
    const checked = await db.$transaction(async (tx) => {
      const update = await tx.sendAttempt.updateMany({
        where: { id, userId, checkedAt: now },
        data: { ...result, deliveredAt: result.status === 'DELIVERED' ? attempt.deliveredAt ?? new Date() : undefined },
      })
      if (update.count && (attempt.providerEvent !== result.providerEvent || attempt.status !== result.status)) {
        await tx.emailDeliveryEvent.create({ data: { attemptId: id, status: result.status, providerEvent: result.providerEvent, errorCode: result.errorCode } })
        if (attempt.status !== result.status) await tx.outreachEvent.create({ data: {
          userId, founderId: attempt.draft.founderId, draftId: attempt.draftId, type: `TEST_${result.status}`,
        } })
      }
      return tx.sendAttempt.findFirst({ where: { id, userId } })
    })
    if (!checked) throw missing()
    send(res, checked)
  })

  router.post('/attempts/:id/receipt', async (req, res) => {
    blankBody.parse(req.body)
    const userId = account(res).id
    const id = routeId.parse(req.params.id)
    const result = await db.$transaction(async (tx) => {
      const attempt = await tx.sendAttempt.findFirst({ where: { id, userId }, include: { draft: { select: { founderId: true } } } })
      if (!attempt) throw missing()
      if (!['ACCEPTED', 'CAPTURED', 'DELIVERED'].includes(attempt.status) || !attempt.messageId) {
        throw conflict('The test must have a provider acceptance or local capture before receipt can be recorded.')
      }
      const receiptAt = new Date()
      const changed = await tx.sendAttempt.updateMany({ where: { id, userId, receiptAt: null }, data: { receiptAt } })
      if (changed.count) await tx.outreachEvent.create({ data: { userId, founderId: attempt.draft.founderId, draftId: attempt.draftId, type: 'TEST_RECEIPT_CONFIRMED' } })
      return tx.sendAttempt.findUniqueOrThrow({ where: { id } })
    })
    send(res, result)
  })

  router.post('/drafts/:id/archive', async (req, res) => {
    blankBody.parse(req.body)
    const id = routeId.parse(req.params.id)
    const userId = account(res).id
    const result = await db.draft.updateMany({ where: { id, userId }, data: { archivedAt: new Date() } })
    if (!result.count) throw missing()
    send(res, await getDraft(db, id, userId))
  })

  router.post('/drafts/:id/restore', async (req, res) => {
    blankBody.parse(req.body)
    const id = routeId.parse(req.params.id)
    const userId = account(res).id
    const result = await db.draft.updateMany({ where: { id, userId }, data: { archivedAt: null } })
    if (!result.count) throw missing()
    send(res, await getDraft(db, id, userId))
  })

  return router
}
