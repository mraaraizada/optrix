import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import type { PrismaClient, Profile } from '@prisma/client'
import { z } from 'zod'
import type { Ai } from './ai.ts'
import { account } from './auth.ts'
import { conflict, send } from './http.ts'
import { extractInput, fact, preferences, profileInput } from './validation.ts'

export function readProfile(row: Profile | null) {
  return row && {
    displayName: row.displayName,
    facts: z.array(fact).parse(row.facts),
    preferences: preferences.parse(row.preferences),
    version: row.version,
    confirmedAt: row.confirmedAt,
  }
}

export function profiles(db: PrismaClient, ai: Ai) {
  const router = Router()

  router.get('/', async (_req, res) => {
    send(res, readProfile(await db.profile.findUnique({ where: { userId: account(res).id } })))
  })

  router.patch('/', async (req, res) => {
    const input = profileInput.parse(req.body)
    const userId = account(res).id
    const updated = await db.$transaction(async (tx) => {
      // The parent row also serializes two concurrent first-time profile writes.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`
      const prior = readProfile(await tx.profile.findUnique({ where: { userId } }))
      if ((prior?.version ?? 0) !== input.expectedVersion) throw conflict('This profile changed. Reload it before saving.')
      const ownedIds = new Set(prior?.facts.map(({ id }) => id).filter(Boolean))
      const requestedIds = input.facts.flatMap(({ id }) => id ? [id] : [])
      if (new Set(requestedIds).size !== requestedIds.length || requestedIds.some((id) => !ownedIds.has(id))) {
        throw conflict('Some profile facts have changed. Reload the latest profile.')
      }
      const values = {
        displayName: input.displayName,
        preferences: input.preferences,
        facts: input.facts.map((item) => ({ ...item, id: item.id || randomUUID() })),
        confirmedAt: new Date(),
        version: input.expectedVersion + 1,
      }
      return tx.profile.upsert({ where: { userId }, create: { userId, ...values }, update: values })
    })
    send(res, readProfile(updated))
  })

  router.post('/extract', async (req, res) => {
    const { text, consent } = extractInput.parse(req.body)
    send(res, await ai.extract(text, consent))
  })
  return router
}
