import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { Router, type Request, type Response, type NextFunction, type CookieOptions } from 'express'
import type { Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { emailAddress, type Config } from './config.ts'
import { blankBody, forbidden, HttpError, routeId, send, unauthorized } from './http.ts'
import type { Mail } from './mail.ts'

const cookieName = 'startupreach_refresh'
const day = 24 * 60 * 60 * 1000
const sessionAge = 7 * day
const tokenText = z.string().regex(/^[a-zA-Z0-9_-]{43}$/)
const digest = (value: string) => createHash('sha256').update(value).digest('hex')
const issueToken = () => randomBytes(32).toString('base64url')
const password = z.string().min(1).max(72).refine((value) => Buffer.byteLength(value) <= 72, 'Password must use at most 72 UTF-8 bytes')
const newPassword = password.refine((value) => value.length >= 12, 'Use at least 12 characters')
const loginInput = z.object({ email: emailAddress, password }).strict()
const addressInput = z.object({ email: emailAddress }).strict()
const registration = z.object({ name: z.string().trim().min(1).max(100).regex(/^[^\r\n\x00]+$/), email: emailAddress, password: newPassword }).strict()
const codeInput = loginInput.extend({ code: z.string().regex(/^\d{6}$/, 'Enter the six-digit code') }).strict()
const tokenInput = z.object({ token: tokenText }).strict()
const jwtClaims = z.object({ sub: routeId, sid: routeId })
const bcryptCost = 12
const minute = 60_000
const codeLifetime = 10 * minute
const codeWindow = 60 * minute

type Account = { id: string; email: string; name: string | null; verifiedAt: Date | null }
const accountSelect = { id: true, email: true, name: true, verifiedAt: true } as const

export function account(res: Response): Account {
  return res.locals.account as Account
}

export function makeAuth(db: PrismaClient, config: Config, mail: Mail) {
  // A missing account and an existing account with a wrong password both perform a bcrypt comparison.
  const dummyHash = bcrypt.hash(randomUUID(), bcryptCost)
  const options: CookieOptions = {
    httpOnly: true,
    secure: config.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/auth',
  }

  function readRefresh(req: Request) {
    const raw = req.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1)
    const parsed = tokenText.safeParse(raw)
    return parsed.success ? parsed.data : undefined
  }

  function issueAccess(user: Account, sid: string) {
    return jwt.sign({ sid }, config.JWT_SECRET, {
      algorithm: 'HS256',
      subject: user.id,
      issuer: 'startupreach',
      audience: 'startupreach-web',
      expiresIn: '10m',
    })
  }

  async function authenticated(res: Response, user: Account, sid: string, raw: string, expiresAt: Date) {
    const hasProfile = Boolean(await db.profile.findUnique({ where: { userId: user.id }, select: { id: true } }))
    res.cookie(cookieName, raw, { ...options, maxAge: Math.max(0, expiresAt.getTime() - Date.now()) })
    send(res, { accessToken: issueAccess(user, sid), user: { id: user.id, email: user.email, name: user.name, verified: Boolean(user.verifiedAt), hasProfile } })
  }

  const codeDigest = (userId: string, nonce: string, code: string) =>
    createHmac('sha256', config.JWT_SECRET).update(`startupreach-verify:${userId}:${nonce}:${code}`).digest('hex')

  async function scheduleCode(tx: Prisma.TransactionClient, user: { id: string; verifiedAt: Date | null }) {
    if (user.verifiedAt) return null
    const now = Date.now()
    const existing = await tx.emailVerification.findUnique({ where: { userId: user.id } })
    const withinWindow = existing && now - existing.windowStart.getTime() < codeWindow
    if (existing && (now - existing.issuedAt.getTime() < minute || (withinWindow && existing.issuedCount >= 5))) return null
    const code = String(randomInt(1_000_000)).padStart(6, '0')
    const nonce = randomUUID()
    const data = {
      nonce, hash: codeDigest(user.id, nonce, code), issuedAt: new Date(now), expiresAt: new Date(now + codeLifetime),
      failures: 0, windowStart: withinWindow ? existing.windowStart : new Date(now), issuedCount: withinWindow ? existing.issuedCount + 1 : 1,
    }
    await tx.emailVerification.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data })
    return { code, nonce }
  }

  async function emailCode(email: string, pending: { code: string; nonce: string } | null) {
    if (!pending) return
    const result = await mail.verificationCode(email, pending.code, pending.nonce)
    if (result.status === 'UNKNOWN' || result.status === 'FAILED') {
      console.warn(JSON.stringify({ event: 'verification_email_unconfirmed', status: result.status }))
    }
  }

  async function issueLink(user: Account, kind: 'VERIFY' | 'RESET') {
    if (mail.authIssue) return
    const raw = issueToken()
    await db.accountToken.create({
      data: { hash: digest(raw), userId: user.id, kind, expiresAt: new Date(Date.now() + (kind === 'VERIFY' ? day : 30 * 60000)) },
    })
    try {
      const result = await mail.accountLink(user.email, kind, raw)
      if (result.status === 'UNKNOWN' || result.status === 'FAILED') {
        console.warn(JSON.stringify({ event: 'account_email_unconfirmed', kind, status: result.status }))
      }
    } catch {
      console.warn(JSON.stringify({ event: 'account_email_unavailable', kind }))
    }
  }

  async function redeemToken(raw: string, kind: 'VERIFY' | 'RESET', passwordHash?: string) {
    const hash = digest(raw)
    const now = new Date()
    const completed = await db.$transaction(async (tx) => {
      const entry = await tx.accountToken.findUnique({ where: { hash } })
      if (!entry || entry.kind !== kind || entry.consumedAt || entry.expiresAt <= now) return false
      // Lock the account row before invalidating sibling tokens to serialize two different valid links.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${entry.userId}::uuid FOR UPDATE`
      if (kind === 'VERIFY') {
        const current = await tx.user.findUnique({ where: { id: entry.userId }, select: { name: true, verifiedAt: true } })
        if (!current || current.name || current.verifiedAt) return false
      }
      const consumed = await tx.accountToken.updateMany({
        where: { hash, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      })
      if (!consumed.count) return false
      await tx.user.update({
        where: { id: entry.userId },
        data: kind === 'VERIFY' ? { verifiedAt: now, passwordHash } : { passwordHash },
      })
      await tx.accountToken.updateMany({
        where: { userId: entry.userId, kind, consumedAt: null },
        data: { consumedAt: now },
      })
      if (kind === 'RESET') {
        await tx.session.updateMany({ where: { userId: entry.userId, revokedAt: null }, data: { revokedAt: now } })
      }
      return true
    })
    if (!completed) throw new HttpError(400, 'INVALID_LINK', 'This link has expired or has already been used.')
  }

  const router = Router()

  router.post('/register', async (req, res) => {
    const input = registration.parse(req.body)
    await mail.accountDestination(input.email)
    const passwordHash = await bcrypt.hash(input.password, bcryptCost)
    const pending = await db.$transaction(async (tx) => {
      // Serialize signup, resend and redemption for this address, including the initial insert.
      await tx.$executeRaw`INSERT INTO "User" (id, email, name, "passwordHash")
        VALUES (${randomUUID()}::uuid, ${input.email}, ${input.name}, ${passwordHash}) ON CONFLICT (email) DO NOTHING`
      await tx.$queryRaw`SELECT id FROM "User" WHERE email = ${input.email} FOR UPDATE`
      const user = await tx.user.findUniqueOrThrow({ where: { email: input.email } })
      const challenge = await scheduleCode(tx, user)
      if (challenge) await tx.user.update({ where: { id: user.id }, data: { name: input.name, passwordHash } })
      return challenge
    })
    await emailCode(input.email, pending)
    send(res, { requested: true }, 202)
  })

  router.post('/resend-verification', async (req, res) => {
    const { email } = addressInput.parse(req.body)
    await mail.accountDestination(email)
    const pending = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE email = ${email} FOR UPDATE`
      const user = await tx.user.findUnique({ where: { email } })
      return user?.name ? scheduleCode(tx, user) : null
    })
    await emailCode(email, pending)
    send(res, { requested: true }, 202)
  })

  router.post('/verify', async (req, res) => {
    if (req.body && 'token' in Object(req.body)) {
      const input = tokenInput.extend({ password: newPassword }).strict().parse(req.body)
      await redeemToken(input.token, 'VERIFY', await bcrypt.hash(input.password, bcryptCost))
      send(res, { verified: true })
      return
    }
    const input = codeInput.parse(req.body)
    const user = await db.user.findUnique({ where: { email: input.email } })
    const validPassword = await bcrypt.compare(input.password, user?.passwordHash ?? await dummyHash)
    const raw = issueToken()
    const activated = user && validPassword && await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`
      const now = new Date()
      const latest = await tx.user.findUnique({ where: { id: user.id }, include: { verification: true } })
      const challenge = latest?.verification
      if (!latest || latest.verifiedAt || latest.passwordHash !== user.passwordHash || !challenge || challenge.expiresAt <= now || challenge.failures >= 5) return null
      const entered = codeDigest(user.id, challenge.nonce, input.code)
      if (!timingSafeEqual(Buffer.from(challenge.hash, 'hex'), Buffer.from(entered, 'hex'))) {
        await tx.emailVerification.update({ where: { userId: user.id }, data: { failures: { increment: 1 } } })
        return null
      }
      const verified = await tx.user.update({ where: { id: user.id }, data: { verifiedAt: now }, select: accountSelect })
      await tx.emailVerification.delete({ where: { userId: user.id } })
      const session = await tx.session.create({
        data: { userId: user.id, expiresAt: new Date(now.getTime() + sessionAge), tokens: { create: { hash: digest(raw) } } },
      })
      return { verified, session }
    })
    if (!activated) throw new HttpError(400, 'INVALID_CODE', 'Check your code and signup password. Request a new code if it has expired.')
    await authenticated(res, activated.verified, activated.session.id, raw, activated.session.expiresAt)
  })

  router.post('/login', async (req, res) => {
    const input = loginInput.parse(req.body)
    const user = await db.user.findUnique({ where: { email: input.email } })
    const valid = await bcrypt.compare(input.password, user?.passwordHash ?? await dummyHash)
    if (!user || !valid) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Check your email and password.')
    if (!user.verifiedAt) throw new HttpError(403, 'EMAIL_UNVERIFIED', 'Verify your email before signing in.')
    const raw = issueToken()
    const session = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`
      const latest = await tx.user.findUnique({ where: { id: user.id }, select: { passwordHash: true, verifiedAt: true } })
      if (!latest?.verifiedAt || latest.passwordHash !== user.passwordHash) {
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'Check your email and password.')
      }
      return tx.session.create({
        data: { userId: user.id, expiresAt: new Date(Date.now() + sessionAge), tokens: { create: { hash: digest(raw) } } },
      })
    })
    await authenticated(res, user, session.id, raw, session.expiresAt)
  })

  router.post(['/forgot', '/forgot-password'], async (req, res) => {
    const { email } = addressInput.parse(req.body)
    const user = await db.user.findUnique({ where: { email } })
    if (user?.verifiedAt) await issueLink(user, 'RESET')
    send(res, { requested: true }, 202)
  })

  router.post(['/reset', '/reset-password'], async (req, res) => {
    const input = tokenInput.extend({ password: newPassword }).strict().parse(req.body)
    await redeemToken(input.token, 'RESET', await bcrypt.hash(input.password, bcryptCost))
    res.clearCookie(cookieName, options)
    send(res, { reset: true })
  })

  router.post('/refresh', async (req, res) => {
    blankBody.parse(req.body)
    const previous = readRefresh(req)
    if (!previous) throw unauthorized()
    const hash = digest(previous)
    const next = issueToken()
    const now = new Date()
    const result = await db.$transaction(async (tx) => {
      const old = await tx.refreshToken.findUnique({
        where: { hash },
        include: { session: { include: { user: { select: accountSelect } } } },
      })
      if (!old || old.session.revokedAt || old.session.expiresAt <= now || !old.session.user.verifiedAt) return null
      const claim = await tx.refreshToken.updateMany({ where: { hash, consumedAt: null }, data: { consumedAt: now } })
      if (!claim.count) {
        await tx.session.update({ where: { id: old.sessionId }, data: { revokedAt: now } })
        return null
      }
      await tx.refreshToken.create({ data: { sessionId: old.sessionId, hash: digest(next) } })
      return old.session
    })
    if (!result) {
      res.clearCookie(cookieName, options)
      throw unauthorized()
    }
    await authenticated(res, result.user, result.id, next, result.expiresAt)
  })

  router.post('/logout', async (req, res) => {
    blankBody.parse(req.body)
    const raw = readRefresh(req)
    if (raw) {
      const stored = await db.refreshToken.findUnique({ where: { hash: digest(raw) } })
      if (stored) await db.session.updateMany({ where: { id: stored.sessionId, revokedAt: null }, data: { revokedAt: new Date() } })
    }
    res.clearCookie(cookieName, options)
    send(res, { signedOut: true })
  })

  async function requireAuth(req: Request, res: Response, next: NextFunction) {
    const bearer = req.get('authorization')?.match(/^Bearer ([\w.-]+)$/)?.[1]
    if (!bearer) throw unauthorized()
    let claims
    try {
      claims = jwtClaims.parse(jwt.verify(bearer, config.JWT_SECRET, {
        algorithms: ['HS256'], issuer: 'startupreach', audience: 'startupreach-web',
      }))
    } catch {
      throw unauthorized()
    }
    const session = await db.session.findFirst({
      where: { id: claims.sid, userId: claims.sub, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { user: { select: accountSelect } },
    })
    if (!session?.user.verifiedAt) throw unauthorized()
    res.locals.account = session.user
    next()
  }

  router.get('/me', requireAuth, (_req, res) => {
    const user = account(res)
    send(res, { id: user.id, email: user.email, name: user.name, verified: Boolean(user.verifiedAt) })
  })

  async function deleteAccount(req: Request, res: Response) {
    const input = z.object({ password }).strict().parse(req.body)
    const user = await db.user.findUniqueOrThrow({ where: { id: account(res).id } })
    if (!await bcrypt.compare(input.password, user.passwordHash)) throw forbidden('The password does not match this account.')
    await db.user.delete({ where: { id: user.id } })
    res.clearCookie(cookieName, options)
    send(res, { deleted: true })
  }
  router.delete('/account', requireAuth, deleteAccount)

  return { router, requireAuth, deleteAccount }
}
