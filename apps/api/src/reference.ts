import { readFileSync } from 'node:fs'
import { z } from 'zod'

export const packData = new URL('../../../data/directory-v3/', import.meta.url)
const labels = z.array(z.string().trim().min(1)).min(1)
const weight = z.number().int().nonnegative().max(100)
const schema = z.object({
  industries: labels, roles: labels, skills: labels, experience_levels: labels, work_modes: labels, locations: labels,
  matching_weights: z.object({ technical_product: weight, role_alignment: weight, industry_interest: weight, verified_shared_background: weight })
    .refine((weights) => Object.values(weights).reduce((sum, value) => sum + value, 0) === 100),
  email_templates: z.array(z.object({ id: z.string(), subject: z.string(), body: z.string() })).min(1),
  email_event_statuses: labels, career_goals: labels, email_tones: labels, contact_discovery_statuses: labels,
  contact_dns_statuses: labels, contact_mailbox_statuses: labels,
  role_tag_map: z.record(z.string(), labels), skill_tag_map: z.record(z.string(), labels),
  constraints: z.object({
    test_recipient: z.string(), production_founder_sending: z.literal(false), missing_values: z.literal('null'),
    matching_scores: z.string(), hiring_default: z.literal('unknown'),
  }).strict(),
}).strict()

export const reference = schema.parse(JSON.parse(readFileSync(new URL('reference_data.json', packData), 'utf8')))
export const introTemplate = reference.email_templates.find((item) => item.id === 'intro')!
