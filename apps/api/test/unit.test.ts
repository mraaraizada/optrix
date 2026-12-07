import assert from 'node:assert/strict'
import test from 'node:test'
import { extractLocally, extractProfileLocally, makeAi, renderDraft } from '../src/ai.ts'
import { assessContact, inspectDomain, normalizedAddress, patternAddress } from '../src/contacts.ts'
import { readConfig } from '../src/config.ts'
import { makeMail, mailStatus } from '../src/mail.ts'
import { resendTransport } from '../src/resend.ts'
import { emailjsTransport } from '../src/emailjs.ts'
import { normalise, scoreFounder } from '../src/matching.ts'
import { profileInput, sendInput } from '../src/validation.ts'

const environment = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://startupreach@localhost/startupreach_test',
  JWT_SECRET: 'local-fixture-only-'.repeat(4),
}
const founder = {
  id: 'founder',
  sharedKeys: ['Indian Institute of Technology Bombay'],
  sources: [{ id: 'edu', factKey: 'education', supportedFields: ['background:indian institute of technology bombay'] }],
  company: {
    skills: ['react'], sector: 'Developer tools', domains: [], roleTags: ['frontend'],
    sources: [{ id: 'product', factKey: 'product' }],
  },
}
const context = {
  screenName: 'Anika Candidate',
  founderName: 'Reva Founder',
  companyName: 'Fixture Tools',
  evidence: [
    { id: 'f1', kind: 'candidate' as const, label: 'Project', value: 'Built a React portfolio site.' },
    { id: 's1', kind: 'company' as const, label: 'Product', value: 'Fixture Tools develops testing software.' },
    { id: 'role-0', kind: 'preference' as const, label: 'Target role', value: 'frontend' },
  ],
}
const options = { goal: 'internship' as const, tone: 'warm' as const, consent: false }

test('normalises explicit aliases and explains supported score components', () => {
  assert.equal(normalise('IIT-Bombay'), 'indian institute of technology bombay')
  const profile = {
    facts: [{ kind: 'skill' as const, title: 'ReactJS' }, { kind: 'education' as const, title: 'Computer science', organization: 'IIT Bombay' }],
    preferences: { roles: ['Front-end developer'], sectors: ['Developer tools'], interests: [], locations: [] },
  }
  const result = scoreFounder(profile, founder)
  assert.equal(result.score, 100)
  assert.equal(result.coverage, 100)
  assert.deepEqual(result.components.background.evidenceIds, ['edu'])
  assert.equal(scoreFounder(null, founder).components.background.status, 'unknown')
  const related = scoreFounder({ ...profile, facts: [{ kind: 'skill', title: 'TypeScript' }] }, founder)
  assert.equal(related.components.technical.points, 18)
  assert.equal(related.components.technical.matches[0].relation, 'related')
  const mobile = scoreFounder({ ...profile, facts: [{ kind: 'skill', title: 'Kotlin' }], preferences: { ...profile.preferences, roles: ['mobile'] } }, founder)
  assert.equal(mobile.components.technical.status, 'no-overlap')
  assert.equal(mobile.components.role.points, 0)
  const data = scoreFounder({ ...profile, facts: [{ kind: 'skill', title: 'SQL' }], preferences: { ...profile.preferences, roles: ['Data engineer'] } }, {
    ...founder, company: { ...founder.company, skills: ['sql'], roleTags: ['data'] },
  })
  assert.equal(data.components.technical.points, 35)
  assert.equal(data.components.role.points, 25)
})

test('structured background requires reviewed evidence for the same type of relationship', () => {
  const education = { kind: 'education' as const, title: 'Engineering', organization: 'Fixture Institute' }
  const profile = { facts: [education], preferences: { roles: [], sectors: [], interests: [], locations: [] } }
  const reviewed = { kind: 'institution', normalizedValue: 'fixture institute', matchReviewedAt: new Date('2026-12-06'), sourceId: 'education-v3' }
  const directory = { ...founder, sharedKeys: [], sources: [], facts: [reviewed] }
  const result = scoreFounder(profile, directory).components.background
  assert.equal(result.points, 15)
  assert.deepEqual(result.evidenceIds, ['education-v3'])
  assert.equal(scoreFounder({ ...profile, facts: [{ ...education, kind: 'employment' }] }, directory).components.background.points, 0)
  assert.equal(scoreFounder(profile, { ...directory, facts: [{ ...reviewed, matchReviewedAt: null }] }).components.background.status, 'unknown')
  assert.equal(scoreFounder(profile, { ...directory, researchNote: 'Identity conflict.' }).components.background.points, 0)
})

test('considers product interests alongside industries without inflating the domain weight', () => {
  const directory = { ...founder, company: { ...founder.company, domains: ['testing'] } }
  const profile = { facts: [], preferences: { roles: [], sectors: ['FinTech'], interests: ['Testing'], locations: [] } }
  const interest = scoreFounder(profile, directory).components.domain
  assert.equal(interest.points, 25)
  assert.equal(interest.matches[0]?.label, 'testing')
  assert.deepEqual(interest.evidenceIds, ['product'])
  const sector = scoreFounder({ ...profile, preferences: { ...profile.preferences, sectors: ['Developer tools'] } }, directory)
  assert.equal(sector.components.domain.points, 25)
  assert.equal(scoreFounder(profile, { ...directory, company: { ...directory.company, sources: [] } }).components.domain.status, 'unknown')
})

test('uses the supplied synthetic frontend, mobile and data profiles with the pack mappings', async () => {
  const { readFile } = await import('node:fs/promises')
  const fixtures = JSON.parse(await readFile(new URL('./fixtures/directory-profiles.json', import.meta.url), 'utf8'))
  assert.equal(fixtures.synthetic, true)
  assert.equal(fixtures.production_import_allowed, false)
  for (const [id, tags, industry] of [
    ['TEST-C1', ['frontend', 'full stack', 'backend', 'api', 'developer tools'], 'Developer tools'],
    ['TEST-C4', ['mobile'], 'FinTech'],
    ['TEST-C5', ['data engineering', 'backend', 'data analysis'], 'Developer tools'],
  ] as const) {
    const candidate = fixtures.candidate_profiles.find((item: { id: string }) => item.id === id)
    const result = scoreFounder({
      facts: candidate.skills.map((title: string) => ({ kind: 'skill', title })),
      preferences: { roles: candidate.preferred_roles, interests: candidate.interests, sectors: [], locations: [] },
    }, {
      id, sharedKeys: [], sources: [], company: {
        externalId: 'fictional-example', skills: [...tags], roleTags: [...tags], domains: [], sector: industry,
        sources: [{ id: 'synthetic-product', factKey: 'product' }],
      },
    })
    assert.equal(result.score, 85)
    assert.equal(result.coverage, 85)
    assert.equal(result.components.background.status, 'unknown')
  }
})

test('extracts reviewable facts from headed text and preserves template evidence', () => {
  const result = extractLocally('Anika Candidate\nSkills: React, TypeScript\nProjects\nPortfolio site\nExperience\nDeveloper at Example Co')
  assert.deepEqual(result.map((item) => item.title), ['React', 'TypeScript', 'Portfolio site', 'Developer'])
  assert.equal(result.at(-1)?.organization, 'Example Co')
  const message = renderDraft(context, options)
  assert.match(message.body, /React portfolio site/)
  assert.match(message.body, /Fixture Tools develops testing software/)
  assert.deepEqual(message.factIds, ['s1', 'role-0', 'f1'])
})

test('declines external AI without consent and falls back after an invalid response', async () => {
  let calls = 0
  const fetcher = (async () => {
    calls += 1
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ factIds: ['invented'], tone: 'warm' }) }] } }] })
  }) as typeof fetch
  const ai = makeAi(readConfig({ ...environment, GEMINI_API_KEY: 'fixture-key', GEMINI_DAILY_LIMIT: '1' }), fetcher)
  assert.equal((await ai.draft(context, options)).provider, 'template')
  assert.equal(calls, 0)
  assert.equal((await ai.draft(context, { ...options, consent: true })).provider, 'template')
  assert.equal(calls, 1)
  assert.equal((await ai.draft(context, { ...options, consent: true })).provider, 'template')
  assert.equal(calls, 1)
  const noKey = makeAi(readConfig(environment), fetcher)
  assert.equal((await noKey.extract('Skills: React, TypeScript', true)).provider, 'local')
  assert.equal(calls, 1)
})

test('validated Gemini plan selects supplied facts without accepting freeform claims', async () => {
  const fetcher = (async (_url, request) => {
    assert.ok(request?.signal)
    assert.doesNotMatch(String(request?.body), /Anika Candidate/)
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ factIds: ['f1', 's1'], tone: 'formal' }) }] } }] })
  }) as typeof fetch
  const model = makeAi(readConfig({ ...environment, GEMINI_API_KEY: 'fixture-key' }), fetcher)
  const result = await model.draft(context, { ...options, consent: true })
  assert.equal(result.provider, 'gemini')
  assert.match(result.body, /^Dear Reva Founder/)
  assert.deepEqual(result.factIds, ['s1', 'role-0', 'f1'])
})

test('requires an exact revision and rejects caller-supplied recipients', () => {
  const payload = { expectedRevision: 2, idempotencyKey: 'e38af96c-af93-4377-8e40-8df473d548f1' }
  assert.ok(sendInput.safeParse(payload).success)
  for (const field of ['to', 'cc', 'bcc', 'envelope', 'recipient', 'userId']) {
    assert.equal(sendInput.safeParse({ ...payload, [field]: 'fixture@example.test' }).success, false)
  }
  assert.equal(sendInput.safeParse({ ...payload, expectedRevision: 0 }).success, false)
  assert.equal(profileInput.safeParse({ displayName: 'Candidate', expectedVersion: 0, facts: [{ kind: 'project', title: 'Project', url: 'javascript:alert(1)' }], preferences: {} }).success, false)
})

test('leaves ambiguous delivery outcomes unknown and hard SMTP rejection failed', () => {
  assert.deepEqual(mailStatus('smtp', { responseCode: 550 }), { status: 'FAILED', errorCode: 'SMTP_REJECTED' })
  assert.deepEqual(mailStatus('capture', { code: 'ETIMEDOUT' }), { status: 'UNKNOWN', errorCode: 'CAPTURE_UNCONFIRMED' })
  const db = {} as Parameters<typeof makeMail>[0]
  const unsafeHost = makeMail(db, readConfig({ ...environment, EMAIL_PROVIDER: 'mailpit', SMTP_HOST: 'external.example', TEST_EMAIL_ALLOWLIST: 'a@example.test' }))
  assert.match(unsafeHost.testIssue || '', /loopback/)
  const productionCapture = makeMail(db, readConfig({ ...environment, NODE_ENV: 'production', APP_ORIGIN: 'https://app.example', EMAIL_PROVIDER: 'mailpit' }))
  assert.match(productionCapture.authIssue || '', /loopback/)
  const unsafeMode = makeMail(db, readConfig({ ...environment, EMAIL_PROVIDER: 'resend', EMAIL_TEST_MODE: 'false' }))
  assert.match(unsafeMode.testIssue || '', /test mode/)
  const mixedCapture = makeMail(db, readConfig({
    ...environment, EMAIL_PROVIDER: 'resend', AUTH_EMAIL_PROVIDER: 'mailpit', TEST_EMAIL_ALLOWLIST: 'a@example.test',
  }))
  assert.match(mixedCapture.testIssue || '', /only use local test delivery/)
})

test('registration email is open to any address that proves ownership via OTP, while a tracked founder address is always blocked', async () => {
  const openDb = {
    contactResearch: { findFirst: async () => null }, company: { findFirst: async () => null },
  } as unknown as Parameters<typeof makeMail>[0]
  const env = { ...environment, EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'fixture-key', EMAIL_FROM: 'hello@app.example.test',
    TEST_EMAIL_ALLOWLIST: 'operator@example.test' }
  const applicant = 'candidate@example.test'

  // No TEST_EMAIL_ALLOWLIST / AUTH_EMAIL_ALLOWLIST membership is required anymore
  // to receive the registration OTP — see mail.ts's accountReady() docstring.
  let recipient
  const fetcher = (async (_url, request) => {
    recipient = JSON.parse(String(request?.body)).to
    return Response.json({ id: '359ea593-bee4-4af9-b13f-e9c2a0346790' })
  }) as typeof fetch
  const open = makeMail(openDb, readConfig(env), fetcher)
  assert.equal(await open.accountDestination(applicant), applicant)
  assert.equal((await open.verificationCode(applicant, '654321', 'fixture-code')).status, 'ACCEPTED')
  assert.deepEqual(recipient, [applicant])

  // Self-test delivery is gated purely on having completed that real OTP
  // verification (verifiedAt set) — no separate allowlist membership needed.
  assert.equal(await open.destination({ email: applicant, verifiedAt: new Date() }), applicant)
  await assert.rejects(open.destination({ email: applicant, verifiedAt: null }), { status: 403 })

  // A tracked founder/company address must still be rejected regardless of any
  // of the above — this is the one restriction that is never relaxed.
  const foundersDb = {
    contactResearch: { findFirst: async () => ({ id: 'tracked' }) }, company: { findFirst: async () => null },
  } as unknown as Parameters<typeof makeMail>[0]
  const withFounder = makeMail(foundersDb, readConfig(env), fetcher)
  await assert.rejects(withFounder.accountDestination(applicant), { status: 403 })
  await assert.rejects(withFounder.destination({ email: applicant, verifiedAt: new Date() }), { status: 403 })
})

test('Resend distinguishes accepted mail, confirmation, rejection and ambiguous errors', async () => {
  const id = '359ea593-bee4-4af9-b13f-e9c2a0346790'
  const transmit = (response: Response) => resendTransport('fixture', async () => response)
    .transmit('hello@example.test', 'self@example.test', 'Test', 'Test body', id)
  assert.deepEqual(await transmit(Response.json({ id })), { status: 'ACCEPTED', messageId: id })
  assert.deepEqual(await transmit(new Response('', { status: 503 })), { status: 'UNKNOWN', errorCode: 'RESEND_UNCONFIRMED' })
  assert.deepEqual(await transmit(new Response('', { status: 429 })), { status: 'FAILED', errorCode: 'RESEND_REJECTED' })
  assert.deepEqual(await transmit(Response.json({ id: null })), { status: 'UNKNOWN', errorCode: 'RESEND_UNCONFIRMED' })
  const lookup = (last_event: string) => resendTransport('fixture', async () => Response.json({ id, last_event })).lookup(id)
  assert.equal((await lookup('sent')).status, 'ACCEPTED')
  assert.equal((await lookup('delivery_delayed')).status, 'ACCEPTED')
  assert.equal((await lookup('delivered')).status, 'DELIVERED')
  assert.equal((await lookup('bounced')).status, 'FAILED')
  assert.equal((await lookup('new_provider_status')).status, 'UNKNOWN')
  await assert.rejects(resendTransport('fixture', async () => new Response('', { status: 403 })).lookup(id), { code: 'DELIVERY_STATUS_UNAVAILABLE' })
})

test('EmailJS sends with the private key over HTTPS and distinguishes accepted, rejected and ambiguous outcomes', async () => {
  let lastRequest: { url: string; body: Record<string, unknown> } | undefined
  const fetcher = (async (url, init) => {
    lastRequest = { url: String(url), body: JSON.parse(String(init?.body)) }
    return new Response('OK', { status: 200 })
  }) as typeof fetch
  const ok = emailjsTransport('service_123', 'public-key', 'private-key', fetcher)
  const result = await ok.transmit('template_abc', 'candidate@example.test', { subject: 'Hi', message: 'Body' }, 'test/1')
  assert.deepEqual(result, { status: 'ACCEPTED' })
  assert.equal(lastRequest?.url, 'https://api.emailjs.com/api/v1.0/email/send')
  assert.deepEqual(lastRequest?.body, {
    service_id: 'service_123', template_id: 'template_abc', user_id: 'public-key', accessToken: 'private-key',
    template_params: { to_email: 'candidate@example.test', subject: 'Hi', message: 'Body' },
  })

  const rejected = emailjsTransport('service_123', 'public-key', 'private-key', async () => new Response('The recipients address is corrupted', { status: 422 }))
  assert.deepEqual(await rejected.transmit('template_abc', 'bad', {}, 'test/2'), { status: 'FAILED', errorCode: 'EMAILJS_REJECTED' })

  const unauthorised = emailjsTransport('service_123', 'public-key', 'private-key', async () => new Response('', { status: 401 }))
  assert.deepEqual(await unauthorised.transmit('template_abc', 'candidate@example.test', {}, 'test/3'), { status: 'FAILED', errorCode: 'EMAILJS_CONFIGURATION' })

  const ambiguous = emailjsTransport('service_123', 'public-key', 'private-key', async () => new Response('', { status: 503 }))
  assert.deepEqual(await ambiguous.transmit('template_abc', 'candidate@example.test', {}, 'test/4'), { status: 'UNKNOWN', errorCode: 'EMAILJS_UNCONFIRMED' })

  const unconfigured = emailjsTransport(undefined, 'public-key', 'private-key', fetcher)
  assert.deepEqual(await unconfigured.transmit('template_abc', 'candidate@example.test', {}, 'test/5'), { status: 'FAILED', errorCode: 'EMAILJS_CONFIGURATION' })
})

test('EmailJS mode routes verification codes and self-tests to the correct template and requires both template IDs', async () => {
  const db = {
    contactResearch: { findFirst: async () => null }, company: { findFirst: async () => null },
  } as unknown as Parameters<typeof makeMail>[0]
  const baseEnv = {
    ...environment, EMAIL_PROVIDER: 'emailjs', TEST_EMAIL_ALLOWLIST: 'candidate@example.test',
    EMAILJS_SERVICE_ID: 'service_123', EMAILJS_PUBLIC_KEY: 'public-key', EMAILJS_PRIVATE_KEY: 'private-key',
  }
  const missingTemplates = makeMail(db, readConfig(baseEnv))
  assert.match(missingTemplates.authIssue || '', /authentication template/)
  assert.match(missingTemplates.testIssue || '', /self-test template/)

  const calls: Array<{ url: string; body: Record<string, unknown> }> = []
  const fetcher = (async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) })
    return new Response('OK', { status: 200 })
  }) as typeof fetch
  const mail = makeMail(db, readConfig({
    ...baseEnv, EMAILJS_AUTH_TEMPLATE_ID: 'template_auth', EMAILJS_SELF_TEST_TEMPLATE_ID: 'template_test',
  }), fetcher)

  const applicant = 'candidate@example.test'
  assert.equal((await mail.verificationCode(applicant, '123456', 'nonce')).status, 'ACCEPTED')
  assert.equal(calls[0].body.template_id, 'template_auth')

  assert.equal((await mail.sendTest(applicant, { subject: 'Draft', body: 'Body' }, 'attempt-1')).status, 'ACCEPTED')
  assert.equal(calls[1].body.template_id, 'template_test')
})

test('reads a text PDF with PDF.js and extracts candidate skill facts', async () => {
  const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const stream = 'BT /F1 12 Tf 24 150 Td (Skills: React, TypeScript) Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let file = '%PDF-1.4\n'
  const offsets = objects.map((body, index) => {
    const offset = file.length
    file += `${index + 1} 0 obj\n${body}\nendobj\n`
    return offset
  })
  const crossRef = file.length
  file += `xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${crossRef}\n%%EOF\n`
  const task = pdf.getDocument({
    data: new TextEncoder().encode(file), isEvalSupported: false, useWasm: false, verbosity: 0,
  })
  try {
    const document = await task.promise
    const page = await document.getPage(1)
    const result = await page.getTextContent()
    const text = result.items.flatMap((item) => 'str' in item ? [item.str] : []).join(' ')
    assert.deepEqual(extractLocally(text).map(({ title }) => title), ['React', 'TypeScript'])
  } finally {
    await task.destroy()
  }
})

test('rejects invalid and oversize CV uploads before loading the PDF worker', async () => {
  const { parsePdf } = await import('../../../src/pdf.js')
  await assert.rejects(parsePdf(new File(['not a PDF'], 'sample.txt', { type: 'text/plain' })), /Choose a PDF file/)
  await assert.rejects(parsePdf(new File(['not a PDF'], 'sample.pdf', { type: 'application/pdf' })), /valid PDF header/)
  const oversize = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.pdf', { type: 'application/pdf' })
  await assert.rejects(parsePdf(oversize), /under 5 MB/)
})

test('CV extraction proposes certifications and preferences without confirming them', () => {
  const result = extractProfileLocally([
    'Name: Reva Fixture', 'Career objective: Build accessible tools', 'Preferred roles: Frontend Developer, QA Engineer',
    'Preferred industries: Developer tools', 'Professional interests: Accessibility', 'Work preferences: remote, hybrid',
    'Certifications', 'Frontend Foundations at Fixture Academy (2025-08)', 'Internships',
    'Frontend Intern at Fictional Lab (2025-08 to 2025-10)',
  ].join('\n'))
  assert.deepEqual(result.profile, {
    displayName: 'Reva Fixture', careerObjective: 'Build accessible tools', roles: ['Frontend Developer', 'QA Engineer'],
    sectors: ['Developer tools'], interests: ['Accessibility'], workModes: ['Remote', 'Hybrid'],
  })
  assert.equal(result.facts[0].kind, 'certification')
  assert.equal(result.facts[0].organization, 'Fixture Academy')
  assert.equal(result.facts[1].end, '2025-10')
  assert.ok(result.facts.every((item) => !item.id))
})

test('DNS records distinguish mail routes, null MX, fallback, NXDOMAIN and temporary failure', async () => {
  const issue = (code: string) => { throw Object.assign(new Error(code), { code }) }
  const fixture = (overrides = {}) => ({
    resolveMx: async () => issue('ENODATA'), resolve4: async () => issue('ENODATA'),
    resolve6: async () => issue('ENODATA'), resolveNs: async () => ['ns.fixture.example.test'], ...overrides,
  }) as unknown as Parameters<typeof inspectDomain>[1]
  const domain = 'fixture.example.test'
  assert.equal((await inspectDomain(domain, fixture({ resolveMx: async () => [{ priority: 0, exchange: '.' }] }))).routing, 'null-mx')
  assert.equal((await inspectDomain(domain, fixture({ resolveMx: async () => [{ priority: 0, exchange: '.' }, { priority: 10, exchange: 'mx.example.test' }] }))).routing, 'invalid-mx')
  assert.equal((await inspectDomain(domain, fixture({ resolve4: async () => ['192.0.2.1'] }))).routing, 'implicit-address')
  const unknown = await inspectDomain(domain, fixture({ resolveMx: async () => issue('ETIMEOUT'), resolve4: async () => ['192.0.2.1'] }))
  assert.equal(unknown.status, 'unknown')
  assert.equal(unknown.existence, 'exists')
  const absent = async () => issue('ENOTFOUND')
  assert.equal((await inspectDomain(domain, fixture({ resolveMx: absent, resolve4: absent, resolve6: absent, resolveNs: absent }))).routing, 'nxdomain')
  assert.equal((await inspectDomain(domain, fixture())).routing, 'no-route')
})

test('independent address checks preserve distinctions and reject ambiguous pattern names', () => {
  assert.deepEqual(normalizedAddress('Help@MÜNCHEN.Example.'), { local: 'help', domain: 'xn--mnchen-3ya.example', address: 'help@xn--mnchen-3ya.example' })
  assert.equal(normalizedAddress('not-an-address'), null)
  assert.equal(normalizedAddress('help @example.test'), null)
  assert.equal(patternAddress('Reva Fixture', 'org.example.test', 'first.last'), 'reva.fixture@org.example.test')
  assert.equal(patternAddress('Reva Middle Fixture', 'org.example.test', 'first.last'), null)
  const result = assessContact({
    address: 'help@mailinator.com', origin: 'PUBLISHED_ROLE', company: { domain: 'org.example.test' },
    founder: null, source: null, patternFormat: null, discoveryMethod: null,
  }, 2, null)
  assert.equal(result.roleBased, true)
  assert.equal(result.disposableDomain, 'listed')
  assert.equal(result.duplicateCount, 2)
  assert.equal(result.companyAssociation, 'different_domain')
  assert.equal(result.dns, null)
})

test('shared-background copy requires matching sourced evidence and identifies both records', () => {
  const base = {
    screenName: 'Fictional Candidate', founderName: 'Fictional Founder', companyName: 'Fixture Company',
    evidence: [{ id: 'candidate-degree', kind: 'candidate' as const, label: 'Education', value: 'Example College' }],
  }
  const options = { tone: 'warm' as const, goal: 'conversation' as const, consent: false }
  assert.doesNotMatch(renderDraft(base, options).body, /both studied/)
  const draft = renderDraft({ ...base, evidence: [...base.evidence, {
    id: 'sourced-founder-degree', kind: 'founder', label: 'education', value: 'Example College',
    sharedBackground: { kind: 'education', organization: 'Example College', candidateFactId: 'candidate-degree' },
  }] }, options)
  assert.match(draft.body, /both studied at Example College/)
  assert.ok(draft.factIds.includes('candidate-degree'))
  assert.ok(draft.factIds.includes('sourced-founder-degree'))
})
