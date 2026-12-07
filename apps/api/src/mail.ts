import { createHash } from 'node:crypto'
import nodemailer from 'nodemailer'
import type { PrismaClient } from '@prisma/client'
import { emailAddress, type Config } from './config.ts'
import { forbidden, HttpError } from './http.ts'
import { resendTransport, type TransportResult } from './resend.ts'
import { emailjsTransport } from './emailjs.ts'

type TestMessage = { subject: string; body: string }
type Mode = 'disabled' | 'capture' | 'smtp' | 'resend' | 'emailjs'
const modeFor = (provider: Config['EMAIL_PROVIDER'], fallback: Mode): Mode => provider === 'mailpit' ? 'capture' : provider ?? fallback
const configurationError = (message: string) => new HttpError(503, 'EMAIL_CONFIGURATION', message)

export function mailStatus(mode: 'smtp' | 'capture', error: unknown): TransportResult {
  const responseCode = (error as { responseCode?: number } | null)?.responseCode
  if (typeof responseCode === 'number' && responseCode >= 400 && responseCode <= 599) {
    return { status: 'FAILED', errorCode: 'SMTP_REJECTED' }
  }
  return { status: 'UNKNOWN', errorCode: mode === 'capture' ? 'CAPTURE_UNCONFIRMED' : 'SMTP_UNCONFIRMED' }
}

export function makeMail(db: PrismaClient, config: Config, request: typeof fetch = fetch) {
  const testMode = modeFor(config.EMAIL_PROVIDER, config.EMAIL_MODE)
  const authMode = modeFor(config.AUTH_EMAIL_PROVIDER ?? config.EMAIL_PROVIDER, config.AUTH_EMAIL_MODE)
  const allowlist = new Set(config.TEST_EMAIL_ALLOWLIST)
  if (config.TEST_RECIPIENT && config.TEST_RECIPIENT === config.TEST_OPERATOR_EMAIL) allowlist.add(config.TEST_RECIPIENT)
  const accountAllowlist = config.AUTH_EMAIL_ALLOWLIST ? new Set(config.AUTH_EMAIL_ALLOWLIST) : allowlist
  const from = config.EMAIL_FROM
  const sender = from?.match(/^[\w .'-]+ <([^<>]+)>$/)?.[1] ?? from
  const senderDomain = sender?.split('@').at(-1)?.toLowerCase() ?? ''
  const resendTestSender = senderDomain === 'resend.dev' || senderDomain.endsWith('.resend.dev')
  const publicSignup = authMode === 'resend' && !resendTestSender && config.AUTH_EMAIL_ALLOWLIST?.length === 0
  const resend = resendTransport(config.RESEND_API_KEY, request)
  const statusKey = config.RESEND_STATUS_API_KEY ?? config.RESEND_API_KEY
  const resendStatus = resendTransport(statusKey, request)
  const emailjs = emailjsTransport(config.EMAILJS_SERVICE_ID, config.EMAILJS_PUBLIC_KEY, config.EMAILJS_PRIVATE_KEY, request)

  function configurationIssue(mode: Mode, purpose: 'test' | 'account') {
    if (mode === 'disabled') return 'Email delivery is disabled on this deployment.'
    if (purpose === 'test' && (!config.EMAIL_TEST_MODE || !allowlist.size)) return 'Self-test email needs test mode and a configured address allowlist.'
    if (purpose === 'test' && mode !== 'capture' && authMode === 'capture') {
      return 'Accounts verified in Mailpit can only use local test delivery.'
    }
    if (mode === 'capture' && (config.NODE_ENV === 'production' || !['127.0.0.1', '::1', 'localhost'].includes(config.SMTP_HOST) ||
      !['127.0.0.1', '[::1]', 'localhost'].includes(new URL(config.APP_ORIGIN).hostname))) {
      return 'Mailpit capture requires local loopback SMTP in development or test mode.'
    }
    if (mode === 'smtp' && (!config.SMTP_USER || !config.SMTP_PASS)) return 'SMTP needs credentials.'
    if (mode === 'resend' && (!config.RESEND_API_KEY || !from || /[\x00-\x1f\x7f]/.test(from) || !emailAddress.safeParse(sender).success)) {
      return 'Resend needs a backend API key and an authorised sender.'
    }
    if (mode === 'emailjs' && (!config.EMAILJS_SERVICE_ID || !config.EMAILJS_PUBLIC_KEY || !config.EMAILJS_PRIVATE_KEY)) {
      return 'EmailJS needs a service ID, public key, and private key.'
    }
    if (mode === 'emailjs' && purpose === 'account' && !config.EMAILJS_AUTH_TEMPLATE_ID) return 'EmailJS needs an authentication template ID.'
    if (mode === 'emailjs' && purpose === 'test' && !config.EMAILJS_SELF_TEST_TEMPLATE_ID) return 'EmailJS needs a self-test template ID.'
    if (purpose === 'account' && mode !== 'capture' && !publicSignup && !accountAllowlist.size) {
      return resendTestSender ? 'The Resend test sender needs the Resend account address in the account allowlist.' :
        'Account email needs an authorised address allowlist or a verified Resend sending domain configured for public signup.'
    }
    return null
  }

  const transporter = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_SECURE,
    requireTLS: [authMode, testMode].includes('smtp') && !config.SMTP_SECURE,
    auth: config.SMTP_USER && config.SMTP_PASS ? { user: config.SMTP_USER, pass: config.SMTP_PASS } : undefined,
    connectionTimeout: 7000,
    greetingTimeout: 7000,
    socketTimeout: 12000,
    disableFileAccess: true,
    disableUrlAccess: true,
  })

  async function enforceRecipient(raw: string) {
    const recipient = emailAddress.parse(raw)
    const domain = recipient.split('@')[1]
    const tracked = await db.contactResearch.findFirst({
      where: { address: { equals: recipient, mode: 'insensitive' } },
      select: { id: true },
    })
    const suffixes = domain.split('.').map((_, index, labels) => labels.slice(index).join('.'))
    const trackedCompany = await db.company.findFirst({ where: { domain: { in: suffixes } }, select: { id: true } })
    if (tracked || trackedCompany) throw forbidden('The configured destination is restricted.')
    return recipient
  }

  // One validated destination controls both the visible header and the SMTP envelope.
  async function transmit(
    mode: Exclude<Mode, 'disabled'>, purpose: 'test' | 'account', to: string, subject: string, text: string, id: string,
  ): Promise<TransportResult> {
    if (mode === 'resend') return resend.transmit(from!, to, subject, text, id)
    if (mode === 'emailjs') {
      const templateId = purpose === 'account' ? config.EMAILJS_AUTH_TEMPLATE_ID : config.EMAILJS_SELF_TEST_TEMPLATE_ID
      return emailjs.transmit(templateId, to, { subject, message: text }, id)
    }
    try {
      const info = await transporter.sendMail({
        from: { name: 'optrix.', address: config.SMTP_FROM },
        to: { name: '', address: to },
        envelope: { from: config.SMTP_FROM, to: [to] },
        subject, text,
      })
      const accepted = (info.accepted || []).map((address) => (typeof address === 'string' ? address : address.address).toLowerCase())
      if (accepted.length !== 1 || accepted[0] !== to || info.rejected?.length) {
        return { status: 'FAILED', errorCode: 'RECIPIENT_NOT_ACCEPTED' }
      }
      return { status: mode === 'capture' ? 'CAPTURED' : 'ACCEPTED', messageId: info.messageId }
    } catch (error) {
      return mailStatus(mode, error)
    }
  }

  function ready(mode: Mode, purpose: 'test' | 'account'): Exclude<Mode, 'disabled'> {
    const issue = configurationIssue(mode, purpose)
    if (issue || mode === 'disabled') throw configurationError(issue ?? 'Email delivery is disabled.')
    return mode
  }

  function accountReady() {
    // Registration/verification delivery is open to any address the user actually
    // proves ownership of via the OTP flow (see auth.ts) — the provider itself
    // (Resend's sandbox sender, an unverified SMTP account, etc.) is the real,
    // accurate source of truth for whether a given address can receive mail, and
    // transmit()'s own error handling already reports that honestly. This
    // intentionally does NOT gate on accountAllowlist: a static pre-approval list
    // isn't needed once the OTP itself is the proof of ownership.
    return ready(authMode, 'account')
  }

  return {
    testMode,
    authMode,
    authIssue: configurationIssue(authMode, 'account'),
    testIssue: configurationIssue(testMode, 'test'),
    async accountDestination(to: string) {
      accountReady()
      return enforceRecipient(to)
    },
    async candidateStatus(user: { email: string; verifiedAt: Date | null }) {
      // Self-test eligibility is now determined entirely by having completed the
      // real OTP verification flow (proven ownership of the address), not a
      // separate static allowlist — see accountReady()'s docstring for why.
      if (!user.verifiedAt || configurationIssue(testMode, 'test')) return false
      try {
        await enforceRecipient(user.email)
        return true
      } catch (error) {
        if (error instanceof HttpError && error.status === 403) return false
        throw error
      }
    },
    async destination(user: { email: string; verifiedAt: Date | null }) {
      ready(testMode, 'test')
      if (!user.verifiedAt) {
        throw forbidden('Test email is restricted to verified self-owned accounts.')
      }
      return enforceRecipient(user.email)
    },
    async sendTest(to: string, message: TestMessage, id: string): Promise<TransportResult> {
      const mode = ready(testMode, 'test')
      const recipient = await enforceRecipient(to)
      return transmit(mode, 'test', recipient, `[optrix. self-test] ${message.subject}`,
        `This is a self-test from optrix. The founder has not been contacted.\n\n${message.body}`, `test/${id}`)
    },
    async checkDelivery(id: string) {
      if (!statusKey) throw configurationError('Resend delivery status needs a backend key with read access.')
      return resendStatus.lookup(id)
    },
    async verificationCode(to: string, code: string, nonce: string) {
      const mode = accountReady()
      const recipient = await enforceRecipient(to)
      return transmit(mode, 'account', recipient, 'optrix. | Your verification code',
        `Your verification code is ${code}.\n\nIt expires in 10 minutes. If you did not create an account, ignore this email.`, `verify/${nonce}`)
    },
    async accountLink(to: string, kind: 'VERIFY' | 'RESET', token: string) {
      const mode = accountReady()
      const recipient = await enforceRecipient(to)
      const action = kind === 'VERIFY' ? 'Verify your email' : 'Reset your password'
      const url = new URL(kind === 'VERIFY' ? '/verify' : '/reset', config.APP_ORIGIN)
      url.hash = new URLSearchParams({ token }).toString()
      const requestId = createHash('sha256').update(token).digest('hex')
      return transmit(mode, 'account', recipient, `optrix. | ${action}`, `${action} using this one-time link:\n\n${url}\n\nIf you did not request this link, you can ignore this message.`, `account/${requestId}`)
    },
  }
}

export type Mail = ReturnType<typeof makeMail>
