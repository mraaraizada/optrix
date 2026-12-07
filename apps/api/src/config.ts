import { z } from 'zod'

export const emailAddress = z.string().trim().toLowerCase().max(254).email()

const optional = (schema: z.ZodType<string>) => z.preprocess((value) => value === '' ? undefined : value, schema.optional())
const origin = z.string().url().refine((value) => {
  const parsed = new URL(value)
  return parsed.origin === value && ['http:', 'https:'].includes(parsed.protocol)
}, 'Use an exact HTTP or HTTPS origin without a trailing slash')
const mode = z.enum(['disabled', 'capture', 'smtp']).default('disabled')
const provider = z.enum(['disabled', 'mailpit', 'resend', 'emailjs'])
const emailList = z.string().transform((value) => value.split(',').map((item) => item.trim()).filter(Boolean)).pipe(z.array(emailAddress))

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().url().refine((value) => /^postgres(?:ql)?:\/\//.test(value)),
  JWT_SECRET: z.string().min(43).refine((value) => !value.startsWith('GENERATE_A_NEW_')),
  APP_ORIGIN: origin.default('http://localhost:5173'),
  ALLOWED_ORIGINS: z.string().default('').transform((value) => value.split(',').map((item) => item.trim()).filter(Boolean)).pipe(z.array(origin)),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(3).default(0),
  AUTH_EMAIL_MODE: mode,
  EMAIL_MODE: mode,
  EMAIL_PROVIDER: provider.optional(),
  AUTH_EMAIL_PROVIDER: provider.optional(),
  AUTH_EMAIL_ALLOWLIST: emailList.optional(),
  EMAIL_TEST_MODE: z.stringbool().default(true),
  EMAIL_FROM: optional(z.string().trim().min(1).max(200)),
  RESEND_API_KEY: optional(z.string().min(1)),
  RESEND_STATUS_API_KEY: optional(z.string().min(1)),
  EMAILJS_SERVICE_ID: optional(z.string().min(1)),
  EMAILJS_PUBLIC_KEY: optional(z.string().min(1)),
  EMAILJS_PRIVATE_KEY: optional(z.string().min(1)),
  EMAILJS_AUTH_TEMPLATE_ID: optional(z.string().min(1)),
  EMAILJS_SELF_TEST_TEMPLATE_ID: optional(z.string().min(1)),
  TEST_EMAIL_ALLOWLIST: emailList.prefault(''),
  MAILPIT_INBOX_URL: origin.refine((value) => ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(value).hostname),
    'Use a loopback Mailpit inbox URL').default('http://127.0.0.1:8025'),
  SMTP_HOST: z.string().default('127.0.0.1'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  SMTP_SECURE: z.stringbool().default(false),
  SMTP_USER: optional(z.string().min(1)),
  SMTP_PASS: optional(z.string().min(1)),
  SMTP_FROM: emailAddress.default('hello@startupreach.test'),
  TEST_RECIPIENT: optional(emailAddress),
  TEST_OPERATOR_EMAIL: optional(emailAddress),
  GEMINI_API_KEY: optional(z.string().min(1)),
  GEMINI_MODEL: z.string().regex(/^gemini-[a-z0-9.-]+$/).default('gemini-3.5-flash-lite'),
  GEMINI_DAILY_LIMIT: z.coerce.number().int().min(1).max(200).default(20),
}).superRefine((config, ctx) => {
  const setError = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
  if (config.NODE_ENV === 'production' && !config.APP_ORIGIN.startsWith('https://')) {
    setError('APP_ORIGIN', 'Production requires HTTPS')
  }
})

export type Config = z.infer<typeof schema>

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const result = schema.safeParse(env)
  if (result.success) return result.data
  const fields = result.error.issues.map((issue) => issue.path.join('.')).join(', ')
  throw new Error(`Invalid environment settings (${fields})`)
}
