import { randomUUID } from 'node:crypto'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { makeAi } from './ai.ts'
import { account, makeAuth } from './auth.ts'
import type { Config } from './config.ts'
import { directory } from './directory.ts'
import { errorHandler, forbidden, missing, send } from './http.ts'
import { makeMail } from './mail.ts'
import { outreach } from './outreach.ts'
import { profiles } from './profile.ts'
import { reference } from './reference.ts'
import { directoryQuality } from './quality.ts'

const accountPreferences = z.object({
  experienceLevel: z.enum(reference.experience_levels).nullable(),
  workMode: z.enum(reference.work_modes).nullable(),
}).strict()

export function createApp(db: PrismaClient, config: Config, aiFetch?: typeof fetch, emailFetch?: typeof fetch) {
  const app = express()
  const mail = makeMail(db, config, emailFetch)
  const ai = makeAi(config, aiFetch)
  const auth = makeAuth(db, config, mail)
  const origins = new Set([config.APP_ORIGIN, ...config.ALLOWED_ORIGINS])
  const safe = new Set(['GET', 'HEAD', 'OPTIONS'])

  app.disable('x-powered-by')
  app.set('trust proxy', config.TRUST_PROXY_HOPS || false)
  app.use(helmet({ strictTransportSecurity: config.NODE_ENV === 'production' ? undefined : false }))
  app.use((_req, res, next) => {
    res.locals.requestId = randomUUID()
    res.setHeader('X-Request-Id', res.locals.requestId)
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    next()
  })
  app.use(cors({
    origin: (origin, done) => done(null, Boolean(origin && origins.has(origin))),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'X-StartupReach-CSRF'],
  }))

  function limiter(windowMs: number, limit: number) {
    return rateLimit({
      windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false,
      message: { error: { code: 'RATE_LIMIT', message: 'Too many requests. Try again in a few minutes.' } },
    })
  }

  app.get('/health', async (_req, res) => {
    try {
      await db.$queryRaw`SELECT 1`
      send(res, { status: 'ok' })
    } catch {
      res.status(503).json({ error: { code: 'NOT_READY', message: 'The service is starting or temporarily unavailable.' } })
    }
  })

  app.use('/api', limiter(60_000, 160), (req, _res, next) => {
    if (!safe.has(req.method) && (!origins.has(req.get('origin') || '') || req.get('X-StartupReach-CSRF') !== '1')) {
      throw forbidden('This request is missing the required browser origin or request header.')
    }
    next()
  }, express.json({ limit: '128kb' }))

  app.get('/api/config', (_req, res) => send(res, {
    accountEmailEnabled: !mail.authIssue,
    accountEmailIssue: mail.authIssue,
    accountEmailInboxUrl: !mail.authIssue && mail.authMode === 'capture' ? config.MAILPIT_INBOX_URL : null,
    geminiEnabled: Boolean(config.GEMINI_API_KEY),
    emailMode: mail.testMode,
  }))

  app.get('/api/sample', async (_req, res) => {
    const companies = await db.company.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true, name: true, domain: true, sector: true, location: true, description: true, indiaBasis: true,
        founders: { select: { name: true, role: true }, orderBy: { name: 'asc' } },
        sources: { where: { founderId: null, factKey: { not: 'contact' } }, select: { id: true, factKey: true, factValue: true, url: true, checkedAt: true } },
      },
      take: 12,
    })
    send(res, companies)
  })

  app.use(['/api/auth/register', '/api/auth/login', '/api/auth/forgot', '/api/auth/forgot-password', '/api/auth/resend-verification', '/api/auth/verify', '/api/auth/reset', '/api/auth/reset-password'], limiter(15 * 60_000, 20))
  app.use('/api/auth', auth.router)
  app.use('/api', auth.requireAuth)
  app.delete('/api/account', auth.deleteAccount)
  app.use('/api/profile/extract', limiter(15 * 60_000, 20))
  app.use('/api/drafts/:id/test', limiter(15 * 60_000, 10))
  app.use('/api/attempts/:id/status', limiter(60_000, 20))
  app.use('/api/profile', profiles(db, ai))

  app.get('/api/reference', (_req, res) => send(res, {
    industries: reference.industries, roles: reference.roles, skills: reference.skills, locations: reference.locations,
    experienceLevels: reference.experience_levels, workModes: reference.work_modes,
  }))
  app.get('/api/directory-quality', async (_req, res) => send(res, await directoryQuality(db)))
  app.get('/api/settings', async (_req, res) => {
    const user = account(res)
    const settings = await db.preference.findUnique({ where: { userId: user.id } })
    send(res, {
      email: user.email,
      verified: Boolean(user.verifiedAt),
      geminiEnabled: Boolean(config.GEMINI_API_KEY),
      emailMode: mail.testMode,
      emailIssue: mail.testIssue,
      canTest: await mail.candidateStatus(user),
      preferences: settings?.settings ?? { experienceLevel: null, workMode: null },
    })
  })
  app.patch('/api/settings', async (req, res) => {
    const userId = account(res).id
    const settings = accountPreferences.parse(req.body)
    await db.preference.upsert({ where: { userId }, create: { userId, settings }, update: { settings } })
    send(res, settings)
  })
  app.use('/api', directory(db), outreach(db, ai, mail))
  app.use((_req, _res, next) => next(missing()))
  app.use(errorHandler)
  return app
}
