import type { Fact, Preferences } from './validation.ts'
import { reference } from './reference.ts'

const aliases: Record<string, string> = {
  js: 'javascript', ts: 'typescript', 'react js': 'react', reactjs: 'react',
  'node js': 'node', nodejs: 'node', 'node.js': 'node', 'rest api': 'api', apis: 'api',
  frontend: 'frontend', 'front end': 'frontend', 'frontend developer': 'frontend',
  'frontend engineer': 'frontend', 'front end developer': 'frontend',
  backend: 'backend', 'back end': 'backend', 'backend engineer': 'backend', 'backend developer': 'backend',
  fullstack: 'full stack', 'full stack engineer': 'full stack', 'full stack developer': 'full stack',
  'mobile developer': 'mobile', 'mobile engineer': 'mobile', 'android developer': 'mobile',
  'data engineer': 'data', 'data scientist': 'data', 'data science': 'data', analytics: 'data',
  'machine learning': 'ml', 'artificial intelligence': 'ai', 'software testing': 'testing',
  'quality assurance': 'testing', qa: 'testing', 'product manager': 'product', 'product design': 'design',
  'financial technology': 'fintech', 'digital health': 'healthtech', 'space tech': 'spacetech', 'ai ml': 'ml',
  'rest apis': 'api',
  bangalore: 'bengaluru', 'iit bombay': 'indian institute of technology bombay',
  'iit roorkee': 'indian institute of technology roorkee',
  'iit kharagpur': 'indian institute of technology kharagpur', 'iit delhi': 'indian institute of technology delhi',
}

const related: Record<string, string[]> = {
  'full stack': ['frontend', 'backend'],
  frontend: ['full stack'], backend: ['full stack'],
  react: ['javascript', 'typescript'], javascript: ['typescript', 'react'], typescript: ['javascript', 'react'],
  android: ['mobile', 'kotlin'], ios: ['mobile', 'swift'], mobile: ['android', 'ios'],
  ai: ['ml'], ml: ['ai'], 'data engineering': ['data', 'sql'], qa: ['testing'],
}

function tagKey(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[-_/]+/g, ' ').replace(/[^\p{L}\p{N}.+#\s]/gu, '').replace(/\s+/g, ' ').trim()
}

export function normalise(value: string) {
  const key = tagKey(value)
  return aliases[key] || key
}

function mappedTags(input: Record<string, string[]>) {
  const result = new Map(Object.entries(input).map(([label, tags]) => [tagKey(label), tags.map(normalise)]))
  for (const [label, tags] of Object.entries(input)) {
    const key = normalise(label)
    if (key !== tagKey(label)) result.set(key, [...new Set([...(result.get(key) ?? []), ...tags.map(normalise)])])
  }
  return result
}

const skillTags = mappedTags(reference.skill_tag_map)
const roleTags = mappedTags(reference.role_tag_map)
export const roleFilterTags = (role: string) => [normalise(role), ...(roleTags.get(tagKey(role)) ?? roleTags.get(normalise(role)) ?? [])]
const weights = reference.matching_weights

export type MatchProfile = { facts: Fact[]; preferences: Preferences }
export type MatchFounder = {
  id: string
  sharedKeys: string[]
  researchNote?: string | null
  sources: { id: string; factKey: string; supportedFields?: string[]; factValue?: string }[]
  facts?: { kind: string; normalizedValue: string; matchReviewedAt: Date | null; sourceId: string }[]
  company: {
    externalId?: string | null
    skills: string[]
    domains: string[]
    sector: string
    roleTags: string[]
    sources: { id: string; factKey: string }[]
  }
}

const backgroundKind = { institution: 'education', prior_company: 'employment' } as const
type BackgroundKind = typeof backgroundKind[keyof typeof backgroundKind]

export function backgroundEvidence(founder: MatchFounder) {
  if (founder.researchNote) return []
  const evidence = (founder.facts ?? []).flatMap((fact) => {
    const kind = backgroundKind[fact.kind as keyof typeof backgroundKind]
    return kind && fact.matchReviewedAt
      ? [{ kind, key: normalise(fact.normalizedValue), sourceId: fact.sourceId }] : []
  })
  for (const source of founder.sources) {
    if (source.factKey !== 'education' && source.factKey !== 'employment') continue
    const kind: BackgroundKind = source.factKey
    const keys = founder.sharedKeys.map(normalise).filter((key) => {
      if (source.supportedFields?.includes(`background:${key}`)) return true
      if (source.supportedFields?.some((field) => field.startsWith('background:'))) return false
      // Older curated sources store the full organization in the sourced assertion.
      return Boolean(source.factValue && ` ${normalise(source.factValue)} `.includes(` ${key} `))
    })
    evidence.push(...keys.map((key) => ({ kind, key, sourceId: source.id })))
  }
  return evidence
}

function backgroundComponent(profile: MatchProfile | null, founder: MatchFounder) {
  const weight = weights.verified_shared_background
  const evidence = backgroundEvidence(founder)
  const candidateFacts = (profile?.facts ?? []).flatMap(({ kind, organization }) =>
    organization && (kind === 'education' || kind === 'employment') ? [{ kind, key: normalise(organization) }] : [])
  const found = evidence.filter((row) => candidateFacts.some(({ kind, key }) => kind === row.kind && key === row.key))
  const known = evidence.some((row) => candidateFacts.some(({ kind }) => row.kind === kind))
  return {
    weight, points: found.length ? weight : 0, status: found.length ? 'overlap' : known ? 'no-overlap' : 'unknown',
    matches: [...new Set(found.map(({ key }) => key))].map((key) => ({ label: key, target: key, relation: 'exact' as const, credit: 1 })),
    evidenceIds: [...new Set((found.length ? found : known ? evidence : []).map(({ sourceId }) => sourceId))],
  }
}

function component(weight: number, candidates: string[], target: string[], evidenceIds: string[], options: {
  mapping?: Map<string, string[]>; binary?: boolean; legacyRelated?: boolean
} = {}) {
  const known = Boolean(candidates.length && target.length && evidenceIds.length)
  const keys = [...new Set(target.map(normalise))].filter(Boolean)
  const tokens = [...new Map(candidates.map((value) => [normalise(value), tagKey(value)])).entries()].filter(([label]) => label)
  const matches = tokens.map(([label, key]) => {
    if (keys.includes(label)) return { label, target: label, relation: 'exact' as const, credit: 1 }
    const mapped = (options.mapping?.get(key) ?? options.mapping?.get(label))?.find((tag) => keys.includes(tag))
    if (mapped) return { label, target: mapped, relation: 'related' as const, credit: 1 }
    const fallback = options.legacyRelated ? related[label]?.find((tag) => keys.includes(tag)) : null
    if (fallback) return { label, target: fallback, relation: 'related' as const, credit: 0.5 }
    return null
  }).filter((item) => item !== null)
  const denominator = options.binary ? 1 : Math.max(1, tokens.length)
  const points = known ? Math.round(Math.min(1, matches.reduce((sum, item) => sum + item.credit, 0) / denominator) * weight) : 0
  return { weight, points, status: !known ? 'unknown' : points ? 'overlap' : 'no-overlap', matches: known ? matches : [], evidenceIds }
}

export function scoreFounder(profile: MatchProfile | null, founder: MatchFounder) {
  const facts = profile?.facts ?? []
  const prefs = profile?.preferences
  const company = founder.company
  const companyEvidence = company.sources.filter(({ factKey }) => factKey === 'product').map(({ id }) => id)
  const sector = component(weights.industry_interest, prefs?.sectors ?? [], [company.sector], companyEvidence)
  const interest = component(weights.industry_interest, prefs?.interests ?? [], [company.sector, ...company.domains], companyEvidence)
  const domain = sector.status === 'unknown' || interest.points > sector.points ? interest : sector
  const components = {
    technical: component(weights.technical_product, facts.filter((item) => item.kind === 'skill').map(({ title }) => title),
      company.skills, companyEvidence, { mapping: skillTags, legacyRelated: !company.externalId }),
    role: component(weights.role_alignment, prefs?.roles ?? [], company.roleTags, companyEvidence, { mapping: roleTags }),
    domain,
    background: backgroundComponent(profile, founder),
  }
  const values = Object.values(components)
  return {
    score: values.reduce((total, item) => total + item.points, 0),
    coverage: values.reduce((total, item) => total + (item.status === 'unknown' ? 0 : item.weight), 0),
    components,
    reasons: values.flatMap((item) => item.matches.map(({ label, relation }) => `${label} (${relation} match)`)),
  }
}
