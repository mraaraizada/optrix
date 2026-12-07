import { z } from 'zod'
import { expectedRevision, routeId } from './http.ts'

export const short = z.string().trim().min(1).max(100)
const date = z.string().regex(/^\d{4}(-(?:0[1-9]|1[0-2]))?$/, 'Enter a year or YYYY-MM')
const webUrl = z.url({ protocol: /^https?$/ }).max(500)

export const fact = z.object({
  id: routeId.optional(),
  kind: z.enum(['education', 'employment', 'skill', 'project', 'certification']),
  title: short,
  organization: short.optional(),
  start: date.optional(),
  end: date.optional(),
  detail: z.string().trim().min(1).max(360).optional(),
  contribution: z.string().trim().min(1).max(300).optional(),
  url: webUrl.optional(),
}).strict().superRefine((value, ctx) => {
  if (value.start && value.end &&
      value.start.padEnd(7, '-01') > value.end.padEnd(7, '-12')) {
    ctx.addIssue({ code: 'custom', path: ['end'], message: 'Use an end date on or after the start date' })
  }
})

export const preferences = z.object({
  interests: z.array(short).max(12).default([]),
  roles: z.array(short).max(12).default([]),
  sectors: z.array(short).max(12).default([]),
  locations: z.array(short).max(12).default([]),
  workModes: z.array(z.enum(['Remote', 'Hybrid', 'On-site', 'Flexible'])).max(4).optional(),
  careerObjective: z.string().trim().min(1).max(360).optional(),
}).strict()

export const profileInput = z.object({
  displayName: short,
  expectedVersion: z.number().int().nonnegative(),
  facts: z.array(fact).max(60),
  preferences,
}).strict().refine((value) => value.facts.length || value.preferences.roles.length, 'Add at least one fact or target role')

export const extractInput = z.object({
  text: z.string().trim().min(20).max(24000),
  consent: z.boolean().default(false),
}).strict()

const page = z.coerce.number().int().positive().max(9999).default(1)
export const founderQuery = z.object({
  q: z.string().trim().max(100).optional(),
  sector: short.optional(),
  location: short.optional(),
  role: short.optional(),
  sort: z.enum(['relevance', 'name', 'company']).default('relevance'),
  cursor: routeId.optional(),
  page,
  limit: z.coerce.number().int().min(1).max(50).default(12),
}).strict()

export const draftOptions = z.object({
  tone: z.enum(['warm', 'direct', 'formal']).default('warm'),
  goal: z.enum(['internship', 'early-career', 'project', 'conversation']).default('internship'),
  consent: z.boolean().default(false),
}).strict()

export const generateInput = draftOptions.extend({ founderId: routeId }).strict()
export const refineInput = draftOptions.extend({ expectedRevision }).strict()
export const revisionInput = z.object({ expectedRevision }).strict()
export const draftEdit = revisionInput.extend({
  subject: z.string().trim().min(1).max(150).regex(/^[^\r\n\u0000-\u001f]+$/, 'Enter one line of text'),
  body: z.string().trim().min(1).max(5000).refine((value) => !value.includes('\0'), 'Use plain text'),
}).strict()
export const sendInput = revisionInput.extend({ idempotencyKey: routeId }).strict()
export const noteInput = z.object({
  founderId: routeId,
  draftId: routeId.optional(),
  type: z.enum(['NOTE', 'REPLY_REPORTED', 'INTERVIEW_REPORTED']),
  notes: z.string().trim().min(1).max(600),
}).strict()
export const outreachQuery = z.object({
  status: z.enum(['all', 'draft', 'reviewed', 'archived', 'PENDING', 'CAPTURED', 'ACCEPTED', 'DELIVERED', 'FAILED', 'UNKNOWN']).default('all'),
  page,
}).strict()
export const historyQuery = z.object({
  event: z.enum(['all', 'drafts', 'tests', 'notes']).default('all'),
  page,
}).strict()

export type Fact = z.infer<typeof fact>
export type Preferences = z.infer<typeof preferences>
export type DraftOptions = z.infer<typeof draftOptions>
