import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import test from 'node:test'
import { PrismaClient } from '@prisma/client'
import { createApp } from '../src/app.ts'
import { readConfig } from '../src/config.ts'
import { applyDiscovery, discoveryManifest } from '../src/contact-discovery.ts'
import { verifyContacts } from '../src/contacts.ts'
import { smtpFixture } from './smtp-fixture.ts'

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl || new URL(databaseUrl).pathname !== '/startupreach_test') {
  throw new Error('Configure an isolated, migrated PostgreSQL database named startupreach_test.')
}

test('verified registration, ownership, profile, sourced draft, and one captured test', { timeout: 80_000 }, async () => {
  const key = randomUUID()
  const firstEmail = `first-${key}@candidate.example.test`
  const secondEmail = `second-${key}@candidate.example.test`
  const password = 'fixture-Strong-Password-1'
  const origin = 'http://localhost:5173'
  const capture = await smtpFixture()
  const db = new PrismaClient({ datasourceUrl: databaseUrl })
  const config = readConfig({
    NODE_ENV: 'test', DATABASE_URL: databaseUrl, JWT_SECRET: 'fixture-integration-secret-'.repeat(3),
    APP_ORIGIN: origin, EMAIL_PROVIDER: 'mailpit',
    SMTP_PORT: String(capture.port), TEST_EMAIL_ALLOWLIST: firstEmail,
  })
  const listener = createApp(db, config).listen(0, '127.0.0.1')
  const extraListeners: typeof listener[] = []
  let fixtureCompanyId: string | undefined
  try {
    await once(listener, 'listening')
    const address = listener.address()
    assert.ok(address && typeof address === 'object')
    const base = `http://127.0.0.1:${address.port}`
    async function request(path: string, status: number | number[], options: {
      method?: string; token?: string; cookie?: string; body?: Record<string, unknown>; wrongOrigin?: boolean; originOverride?: string
    } = {}) {
      const response = await fetch((options.originOverride || base) + path, {
        method: options.method || 'GET',
        headers: {
          Origin: options.wrongOrigin ? 'https://unapproved.example' : origin,
          ...(options.method ? { 'Content-Type': 'application/json', 'X-StartupReach-CSRF': '1' } : {}),
          ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
          ...(options.cookie ? { Cookie: options.cookie } : {}),
        },
        ...(options.method ? { body: JSON.stringify(options.body || {}) } : {}),
      })
      const result = await response.json()
      const expected = Array.isArray(status) ? status : [status]
      assert.ok(expected.includes(response.status), `${options.method || 'GET'} ${path} returned ${response.status}, expected ${expected.join(' or ')} ${JSON.stringify(result.error || {})}`)
      return { result, status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0], setCookie: response.headers.get('set-cookie') }
    }
    function tokenFromMail(email: string) {
      const message = [...capture.messages].reverse().find((item) => item.to[0] === email)
      assert.ok(message)
      // Nodemailer uses quoted-printable for long URLs.
      const plain = message.data.replace(/=\r?\n/g, '').replace(/=3D/g, '=')
      const match = /#token=([A-Za-z0-9_-]{43})/.exec(plain)
      assert.ok(match, 'A captured verification or reset link exists')
      return match[1]
    }
    async function verify(email: string) {
      const registration = { name: 'Fictional Candidate', email, password }
      await request('/api/auth/register', 202, { method: 'POST', body: registration })
      const pending = await db.user.findUniqueOrThrow({ where: { email }, include: { verification: true } })
      assert.equal(pending.verifiedAt, null)
      assert.notEqual(pending.passwordHash, password)
      await request('/api/auth/login', 403, { method: 'POST', body: { email, password } })
      const latest = () => [...capture.messages].reverse().find((item) => item.to[0] === email)
      const firstCode = latest()?.data.match(/code is (\d{6})/)?.[1]
      assert.ok(firstCode)
      assert.match(latest()?.data ?? '', /Subject: optrix\. \| Your verification code/)
      assert.notEqual(pending.verification?.hash, firstCode)
      if (email === firstEmail) {
        const wrong = firstCode === '000000' ? '000001' : '000000'
        await request('/api/auth/verify', 400, { method: 'POST', body: { email, password, code: wrong } })
        assert.equal(await db.emailVerification.findUnique({ where: { userId: pending.id } }).then((entry) => entry?.failures), 1)
        await db.emailVerification.update({ where: { userId: pending.id }, data: { failures: 4 } })
        await request('/api/auth/verify', 400, { method: 'POST', body: { email, password, code: wrong } })
        await request('/api/auth/verify', 400, { method: 'POST', body: { email, password, code: firstCode } })
        const messages = capture.messages.length
        await request('/api/auth/resend-verification', 202, { method: 'POST', body: { email } })
        assert.equal(capture.messages.length, messages)
        await db.emailVerification.update({ where: { userId: pending.id }, data: { issuedAt: new Date(Date.now() - 61_000), expiresAt: new Date(0), failures: 0 } })
        await request('/api/auth/verify', 400, { method: 'POST', body: { email, password, code: firstCode } })
        await request('/api/auth/resend-verification', 202, { method: 'POST', body: { email } })
        assert.equal(capture.messages.length, messages + 1)
      }
      const code = latest()?.data.match(/code is (\d{6})/)?.[1]
      assert.ok(code)
      await request('/api/auth/verify', 400, { method: 'POST', body: { email, password: 'incorrect-password', code } })
      const activated = await request('/api/auth/verify', 200, { method: 'POST', body: { email, password, code } })
      assert.match(activated.result.data.accessToken, /\./)
      assert.equal(activated.result.data.user.name, registration.name)
      assert.equal(activated.result.data.user.hasProfile, false)
      await request('/api/auth/verify', 400, { method: 'POST', body: { email, password, code } })
      return activated
    }

    await request('/health', 200)
    await request('/api/profile', 401)
    await request('/api/auth/register', 403, { method: 'POST', body: { email: firstEmail }, wrongOrigin: true })
    const first = await verify(firstEmail)
    const second = await verify(secondEmail)
    assert.match(first.setCookie || '', /HttpOnly/i)
    assert.match(first.setCookie || '', /SameSite=Strict/i)
    assert.ok(first.cookie)
    const one = first.result.data.accessToken as string
    const two = second.result.data.accessToken as string

    const company = await db.company.create({
      data: {
        name: `Fixture Tools ${key.slice(0, 8)}`, domain: `fixture-${key}.example.test`, description: 'Fixture Tools builds testing software.',
        sector: 'Developer tools', location: 'Mumbai', indiaBasis: 'Fictional Mumbai fixture.', inclusionReason: 'Integration fixture.',
        skills: ['react'], roleTags: ['frontend'], domains: ['testing'],
      },
    })
    fixtureCompanyId = company.id
    const founder = await db.founder.create({ data: { name: 'Reva Fixture', companyId: company.id, role: 'Founder', background: 'Fictional founder fixture.', sharedKeys: [] } })
    await db.source.create({ data: { key: key + ':product', companyId: company.id, url: 'https://example.test/product', factKey: 'product', factValue: company.description, checkedAt: new Date() } })
    const institution = 'Fixture Institute'
    const studied = await db.source.create({ data: { key: key + ':study', companyId: company.id, founderId: founder.id,
      url: 'https://example.test/education', factKey: 'background', factValue: 'Reva Fixture studied at Fixture Institute.', checkedAt: new Date() } })
    const structuredFact = { externalId: `${key}-fact`, founderId: founder.id, sourceId: studied.id, kind: 'institution', value: institution,
      normalizedValue: 'fixture institute', eligibleForReview: true, evidenceStatus: 'source_reported',
      matchReviewedAt: new Date(), matchReviewUrl: studied.url }
    await db.founderFact.create({ data: structuredFact })
    await db.founderResearchQueue.create({ data: { founderId: founder.id,
      tasks: ['research_public_professional_contact'], contactState: 'not_found_in_reviewed_sources', exhaustive: false } })
    await request('/api/drafts', 409, { method: 'POST', token: one, body: { founderId: founder.id } })
    const contactKey = 'fixture-pattern-' + key
    const discoveredAddress = `reva.fixture@${company.domain}`
    const documentedPattern = discoveryManifest.parse({
      contacts: [{
        key: contactKey, company: company.domain, founder: founder.name, kind: 'documented_pattern', format: 'first.last',
        url: `https://${company.domain}/contact-policy`, method: 'official_contact',
        statement: 'The fictional company publishes a first.last convention.', reviewedAt: '2026-12-06',
      }],
    })
    await db.$transaction((tx) => applyDiscovery(tx, documentedPattern))
    await db.$transaction((tx) => applyDiscovery(tx, documentedPattern))
    assert.equal(await db.contactResearch.count({ where: { founderId: founder.id, origin: 'INFERRED' } }), 1)
    const offsite = { ...documentedPattern, contacts: documentedPattern.contacts.map((entry) => ({
      ...entry, key: 'outside-' + key, url: 'https://outside.example.test/pattern',
    })) }
    await assert.rejects(db.$transaction((tx) => applyDiscovery(tx, offsite)), /company-published/)
    const foundContact = await db.contactResearch.findUniqueOrThrow({ where: { key: 'discovery:' + contactKey } })
    assert.equal(foundContact.address, discoveredAddress)
    assert.equal(foundContact.sendAllowed, false)
    let temporaryFailure = false
    const dns = {
      async resolveMx() {
        if (temporaryFailure) throw Object.assign(new Error('Fixture timeout'), { code: 'ETIMEOUT' })
        return [{ priority: 10, exchange: 'mx.example.test' }]
      },
      async resolve4() { return [] }, async resolve6() { return [] }, async resolveNs() { return ['ns.example.test'] },
    } as unknown as Parameters<typeof verifyContacts>[1]
    await verifyContacts(db, dns)
    temporaryFailure = true
    await verifyContacts(db, dns)
    await db.$transaction((tx) => applyDiscovery(tx, discoveryManifest.parse({ mailboxEvidence: [{
      contactKey: 'discovery:' + contactKey, address: discoveredAddress, url: 'https://fixture.example.test/evidence',
      reviewedAt: '2026-12-06', status: 'rejected_with_evidence',
      finding: 'Synthetic record of an independently documented closure.',
    }] })))
    await request('/api/directory-quality', 401)
    const quality = (await request('/api/directory-quality', 200, { token: one })).result.data
    assert.equal(quality.contacts.inferred, 1)
    assert.equal(quality.contacts.unknownDomains, 1)
    assert.equal(quality.contacts.rejected, 1)
    assert.equal(quality.integrity.invalidContactRelationships, 0)
    assert.equal(JSON.stringify(quality).includes(discoveredAddress), false)
    const body = {
      displayName: 'Asha Candidate', expectedVersion: 0,
      facts: [{ kind: 'skill', title: 'React' }, { kind: 'project', title: 'Candidate portfolio', contribution: 'Built a portfolio in React' },
        { kind: 'education', title: 'Engineering', organization: institution }],
      preferences: { roles: ['Mobile Developer', 'frontend'], sectors: ['Developer tools'], careerObjective: 'Build accessible tools', workModes: ['Remote'] },
    }
    const profile = await request('/api/profile', 200, { method: 'PATCH', token: one, body })
    assert.equal(profile.result.data.version, 1)
    assert.ok(profile.result.data.facts[0].id)
    assert.equal(profile.result.data.preferences.careerObjective, 'Build accessible tools')
    assert.equal((await request('/api/profile', 200, { token: two })).result.data, null)
    await request('/api/profile', 409, { method: 'PATCH', token: one, body })
    await request('/api/profile', 409, { method: 'PATCH', token: two, body: {
      ...body, facts: [{ ...body.facts[0], id: profile.result.data.facts[0].id }],
    } })
    const extracted = await request('/api/profile/extract', 200, { method: 'POST', token: one, body: { text: 'Skills: React, TypeScript\nProjects\nCandidate portfolio', consent: false } })
    assert.equal(extracted.result.data.provider, 'local')
    assert.equal(extracted.result.data.facts.length, 3)
    const directory = await request(`/api/founders/${founder.id}`, 200, { token: one })
    assert.ok(directory.result.data.match.score > 0)
    assert.equal(directory.result.data.match.components.background.points, 15)
    assert.deepEqual(directory.result.data.match.components.background.evidenceIds, [studied.id])
    assert.equal(directory.result.data.facts[0].externalId, structuredFact.externalId)
    assert.equal(directory.result.data.researchQueue.exhaustive, false)
    assert.equal(directory.result.data.company.sources[0].url, 'https://example.test/product')
    const inspected = directory.result.data.contact[0]
    assert.equal(inspected.origin, 'INFERRED')
    assert.equal(inspected.checks.pattern.outcome, 'matches')
    assert.equal(inspected.mailboxStatus, 'rejected_with_evidence')
    assert.equal(inspected.verificationStatus, 'unknown')
    assert.deepEqual(inspected.history.map(({ domainStatus }: { domainStatus: string }) => domainStatus), ['unknown', 'valid'])
    const filters = new URLSearchParams({ q: company.name, sector: company.sector, location: company.location ?? '', role: 'frontend', sort: 'company', page: '1', limit: '1' })
    const filtered = await request(`/api/founders?${filters}`, 200, { token: one })
    assert.equal(filtered.result.data.total, 1)
    assert.equal(filtered.result.data.items[0].id, founder.id)
    assert.equal((await request(`/api/founders?q=${company.name}&role=mobile`, 200, { token: one })).result.data.total, 0)
    assert.deepEqual((await request(`/api/founders?q=${company.name}&cursor=${founder.id}`, 200, { token: one })).result.data.items, [])
    const startup = await request(`/api/startups/${company.id}`, 200, { token: one })
    assert.equal(startup.result.data.founders[0].id, founder.id)
    assert.deepEqual(startup.result.data.sources.map(({ url }: { url: string }) => url), ['https://example.test/product'])
    const reference = await request('/api/reference', 200, { token: one })
    assert.ok(reference.result.data.roles.includes('Frontend Developer'))
    const preferences = { experienceLevel: 'Student', workMode: 'Remote' }
    await request('/api/settings', 200, { method: 'PATCH', token: one, body: preferences })
    assert.deepEqual((await request('/api/settings', 200, { token: one })).result.data.preferences, preferences)
    assert.deepEqual((await request('/api/settings', 200, { token: two })).result.data.preferences, { experienceLevel: null, workMode: null })
    await request('/api/settings', 400, { method: 'PATCH', token: one, body: { ...preferences, userId: second.result.data.user.id } })
    await request(`/api/saved/${founder.id}`, 200, { method: 'PUT', token: one })
    await request(`/api/saved/${founder.id}`, 200, { method: 'POST', token: one })
    assert.equal((await request('/api/saved', 200, { token: one })).result.data.total, 1)
    assert.equal((await request('/api/saved', 200, { token: two })).result.data.total, 0)

    const generated = await request('/api/drafts', 201, { method: 'POST', token: one, body: { founderId: founder.id } })
    const draft = generated.result.data
    assert.equal(draft.current.provider, 'template')
    assert.match(draft.current.body, /Built a portfolio in React/)
    assert.match(draft.current.subject, /frontend/i)
    const sharedClaim = draft.current.evidence.find((item: { id: string }) => item.id === structuredFact.externalId)
    assert.equal(sharedClaim.url, studied.url)
    assert.deepEqual(sharedClaim.sharedBackground, {
      kind: 'education', organization: institution, candidateFactId: profile.result.data.facts[2].id,
    })
    const draftPath = `/api/drafts/${draft.id}`
    const updatedProfile = await request('/api/profile', 200, { method: 'PATCH', token: one, body: {
      ...body, expectedVersion: 1, facts: [{ ...profile.result.data.facts[0], title: 'Flutter' }],
      preferences: { roles: ['Mobile Developer'], sectors: ['FinTech'] },
    } })
    assert.equal(updatedProfile.result.data.version, 2)
    assert.equal(updatedProfile.result.data.facts[0].id, profile.result.data.facts[0].id)
    const oldDraft = (await request(draftPath, 200, { token: one })).result.data
    assert.equal(oldDraft.current.profileVersion, 1)
    assert.deepEqual(oldDraft.current.evidence, draft.current.evidence)
    const matchedAgain = await request(`/api/founders/${founder.id}`, 200, { token: one })
    assert.ok(matchedAgain.result.data.match.score < directory.result.data.match.score)
    const version1 = { expectedRevision: 1 }
    const version2 = { expectedRevision: 2 }
    await request(draftPath, 404, { token: two })
    await request(`${draftPath}/approve`, 404, { method: 'POST', token: two, body: version1 })
    await request(`${draftPath}/test`, 403, { method: 'POST', token: two, body: { ...version1, idempotencyKey: randomUUID() } })
    await request(`${draftPath}/test`, 409, { method: 'POST', token: one, body: { ...version1, idempotencyKey: randomUUID() } })
    await request(`${draftPath}/approve`, 200, { method: 'POST', token: one, body: version1 })
    const edited = await request(draftPath, 200, { method: 'PATCH', token: one, body: { ...version1, subject: 'Updated subject', body: draft.current.body } })
    assert.equal(edited.result.data.approvedRevision, null)
    assert.ok(edited.result.data.revisions.find(({ revision }: { revision: number }) => revision === 1).approvedAt)
    await request(`${draftPath}/approve`, 409, { method: 'POST', token: one, body: version1 })
    await request(`${draftPath}/approve`, 200, { method: 'POST', token: one, body: version2 })
    for (const key of ['to', 'cc', 'bcc', 'headers', 'envelope']) {
      await request(`${draftPath}/test`, 400, { method: 'POST', token: one, body: { ...version2, idempotencyKey: randomUUID(), [key]: 'restricted@fixture.example.test' } })
    }
    const competing = await Promise.all([1, 2].map(() =>
      request(`${draftPath}/test`, [200, 201], { method: 'POST', token: one, body: { ...version2, idempotencyKey: randomUUID() } })))
    assert.deepEqual(competing.map(({ status }) => status).sort(), [200, 201])
    const attempt = competing.find(({ status }) => status === 201)?.result.data
    assert.ok(attempt)
    assert.equal(attempt.status, 'CAPTURED')
    assert.equal(attempt.actualRecipient, firstEmail)
    assert.ok(attempt.messageId)
    assert.ok(competing.every(({ result }) => result.data.id === attempt.id))
    const messages = capture.messages.filter(({ data }) => data.includes('[optrix. self-test]'))
    assert.equal(messages.length, 1)
    assert.deepEqual(messages[0].to, [firstEmail])
    assert.match(messages[0].data, /Subject: \[optrix\. self-test\] Updated subject/)
    await request(`/api/attempts/${attempt.id}/receipt`, 404, { method: 'POST', token: two })
    await request(`/api/attempts/${attempt.id}/receipt`, 200, { method: 'POST', token: one })
    await request('/api/outreach/notes', 201, { method: 'POST', token: one, body: { founderId: founder.id, draftId: draft.id, type: 'NOTE', notes: 'Fictional review note' } })
    const tracker = await request('/api/outreach', 200, { token: one })
    const selfTests = await request('/api/outreach/events?event=tests', 200, { token: one })
    assert.ok(selfTests.result.data.items.every(({ type }: { type: string }) => type.startsWith('TEST_')))
    assert.deepEqual((await request('/api/outreach/events?event=tests', 200, { token: two })).result.data.items, [])
    assert.deepEqual((await request('/api/drafts', 200, { token: one })).result.data.items.map(({ id }: { id: string }) => id), [draft.id])
    assert.ok(tracker.result.data.activity.some((event: { type: string }) => event.type === 'TEST_RECEIPT_CONFIRMED'))
    assert.equal(await db.sendAttempt.count({ where: { draftId: draft.id } }), 1)
    const archived = await request(`${draftPath}/archive`, 200, { method: 'POST', token: one })
    assert.ok(archived.result.data.archivedAt)
    const restored = await request(`${draftPath}/restore`, 200, { method: 'POST', token: one })
    assert.equal(restored.result.data.archivedAt, null)
    const regenerated = await request(`${draftPath}/refine`, 200, { method: 'POST', token: one, body: { ...version2, tone: 'formal', goal: 'conversation' } })
    assert.equal(regenerated.result.data.currentRevision, 3)
    assert.equal(regenerated.result.data.approvedRevision, null)
    assert.equal(regenerated.result.data.attempts[0].status, 'CAPTURED')
    assert.deepEqual(regenerated.result.data.attempts[0].deliveryEvents.map(({ status }: { status: string }) => status), ['CAPTURED', 'PENDING'])
    const secondConnection = new PrismaClient({ datasourceUrl: databaseUrl })
    try {
      assert.equal(await secondConnection.sendAttempt.findUnique({ where: { id: attempt.id } }).then((row) => row?.status), 'CAPTURED')
    } finally {
      await secondConnection.$disconnect()
    }

    const providerId = randomUUID()
    const providerCalls: { url: string; options?: RequestInit }[] = []
    let providerStatus = 200
    const provider = (async (url: string, options?: RequestInit) => {
      providerCalls.push({ url, options })
      if (options?.method === 'GET') return Response.json({ id: providerId, last_event: 'delivered' })
      return Response.json({ id: providerId }, { status: providerStatus })
    }) as typeof fetch
    async function startApi(settings: typeof config, client: PrismaClient = db) {
      const server = createApp(client, settings, undefined, provider).listen(0, '127.0.0.1')
      extraListeners.push(server)
      await once(server, 'listening')
      const address = server.address()
      assert.ok(address && typeof address === 'object')
      return `http://127.0.0.1:${address.port}`
    }
    const hostedConfig = { ...config, EMAIL_PROVIDER: 'resend' as const, EMAIL_FROM: 'optrix. <onboarding@resend.dev>' }
    const unconfigured = await startApi(hostedConfig)
    const version3 = { expectedRevision: 3 }
    await request(`${draftPath}/approve`, 200, { method: 'POST', token: one, body: version3 })
    const testBody = { ...version3, idempotencyKey: randomUUID() }
    const disabled = await request(`${draftPath}/test`, 503, { method: 'POST', token: one, body: testBody, originOverride: unconfigured })
    assert.equal(disabled.result.error.code, 'EMAIL_CONFIGURATION')
    assert.equal(providerCalls.length, 0)
    const configured = { ...hostedConfig, RESEND_API_KEY: 'fixture-resend-key' }
    const failingDb = db.$extends({ query: { sendAttempt: { create() { throw new Error('Fixture reservation failure') } } } })
    const failedDbApi = await startApi(configured, failingDb as unknown as PrismaClient)
    await request(`${draftPath}/test`, 500, { method: 'POST', token: one, body: testBody, originOverride: failedDbApi })
    assert.equal(providerCalls.length, 0)
    const hosted = await startApi(configured)
    await request(`${draftPath}/test`, 403, { method: 'POST', token: two, body: testBody, originOverride: hosted })
    const accepted = (await request(`${draftPath}/test`, 201, { method: 'POST', token: one, body: testBody, originOverride: hosted })).result.data
    assert.equal(accepted.status, 'ACCEPTED')
    assert.equal(accepted.messageId, providerId)
    assert.deepEqual(JSON.parse(String(providerCalls[0].options?.body)).to, [firstEmail])
    assert.deepEqual(Object.keys(JSON.parse(String(providerCalls[0].options?.body))).sort(), ['from', 'subject', 'text', 'to'])
    assert.equal(new Headers(providerCalls[0].options?.headers).get('Idempotency-Key'), `startupreach/test/${accepted.id}`)
    await request(`${draftPath}/test`, 200, { method: 'POST', token: one, body: testBody, originOverride: hosted })
    assert.equal(providerCalls.length, 1)
    await request(`/api/attempts/${accepted.id}/status`, 404, { method: 'POST', token: two, originOverride: hosted })
    const delivered = (await request(`/api/attempts/${accepted.id}/status`, 200, { method: 'POST', token: one, originOverride: hosted })).result.data
    assert.equal(delivered.status, 'DELIVERED')
    assert.ok(delivered.deliveredAt)
    await request(`/api/attempts/${accepted.id}/status`, 429, { method: 'POST', token: one, originOverride: hosted })
    const dashboard = await request('/api/dashboard', 200, { token: one, originOverride: hosted })
    assert.ok(dashboard.result.data.activity.some(({ type }: { type: string }) => type === 'TEST_DELIVERED'))
    const editedAgain = await request(draftPath, 200, { method: 'PATCH', token: one, body: { ...version3, subject: 'Provider failure example', body: draft.current.body } })
    const revision4 = { expectedRevision: editedAgain.result.data.currentRevision }
    await request(`${draftPath}/test`, 409, { method: 'POST', token: one, body: { ...revision4, idempotencyKey: randomUUID() }, originOverride: hosted })
    await request(`${draftPath}/approve`, 200, { method: 'POST', token: one, body: revision4 })
    providerStatus = 403
    const failed = await request(`${draftPath}/test`, 201, { method: 'POST', token: one, body: { ...revision4, idempotencyKey: randomUUID() }, originOverride: hosted })
    assert.equal(failed.result.data.status, 'FAILED')
    assert.equal(failed.result.data.errorCode, 'RESEND_CONFIGURATION')
    const revision5 = { expectedRevision: 5 }
    await request(draftPath, 200, { method: 'PATCH', token: one, body: { ...revision4, subject: 'Ambiguous provider fixture', body: draft.current.body } })
    await request(`${draftPath}/approve`, 200, { method: 'POST', token: one, body: revision5 })
    providerStatus = 503
    const sendBody = { ...revision5, idempotencyKey: randomUUID() }
    const ambiguous = await request(`${draftPath}/test`, 201, { method: 'POST', token: one, body: sendBody, originOverride: hosted })
    assert.equal(ambiguous.result.data.status, 'UNKNOWN')
    const afterFailure = providerCalls.length
    await request(`${draftPath}/test`, 200, { method: 'POST', token: one, body: { ...sendBody, idempotencyKey: randomUUID() }, originOverride: hosted })
    assert.equal(providerCalls.length, afterFailure)

    const rotated = await request('/api/auth/refresh', 200, { method: 'POST', cookie: first.cookie })
    assert.notEqual(rotated.cookie, first.cookie)
    await request('/api/auth/refresh', 401, { method: 'POST', cookie: first.cookie })
    await request('/api/profile', 401, { token: rotated.result.data.accessToken })
    await request('/api/auth/forgot-password', 202, { method: 'POST', body: { email: firstEmail } })
    const resetToken = tokenFromMail(firstEmail)
    const storedReset = await db.accountToken.findUnique({ where: { hash: createHash('sha256').update(resetToken).digest('hex') } })
    assert.equal(storedReset?.kind, 'RESET')
    assert.ok(storedReset.expiresAt > new Date(), 'The reset link expiry is in the future')
    const resetPassword = 'fixture-Updated-Password-2'
    await request('/api/auth/reset-password', 200, { method: 'POST', body: { token: resetToken, password: resetPassword } })
    await request('/api/auth/login', 401, { method: 'POST', body: { email: firstEmail, password } })
    const resetLogin = await request('/api/auth/login', 200, { method: 'POST', body: { email: firstEmail, password: resetPassword } })
    await request('/api/account', 200, { method: 'DELETE', token: resetLogin.result.data.accessToken, body: { password: resetPassword } })
    assert.equal(await db.sendAttempt.count({ where: { draftId: draft.id } }), 0)
    await request('/api/auth/logout', 200, { method: 'POST', cookie: second.cookie })
    await request('/api/profile', 401, { token: two })
  } finally {
    for (const server of extraListeners) {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
    listener.closeAllConnections()
    await new Promise<void>((resolve) => listener.close(() => resolve()))
    await capture.close()
    try {
      await db.user.deleteMany({ where: { email: { in: [firstEmail, secondEmail] } } })
      if (fixtureCompanyId) {
        await db.founder.deleteMany({ where: { companyId: fixtureCompanyId } })
        await db.company.deleteMany({ where: { id: fixtureCompanyId } })
      }
    } finally {
      await db.$disconnect()
    }
  }
})
