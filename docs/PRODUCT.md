# Product requirements for optrix.

The app was developed for the Proofr Founding Full-Stack Technology Internship assignment. It helps candidates find relevant founders at Indian startups and prepare truthful, personalised career outreach. The assignment deadline is 7 December 2026 at 18:00 IST. The submission accepts a hosted link or reproducible GitHub setup. [Proofr submission form](https://tally.so/r/KplXXz)

## 1. Candidate journey

A candidate registers with their name, email, and password. They enter a single-use six-digit code and their signup password to verify the account and open profile setup. They confirm a profile through CV import or manual entry, discover ranked founders, inspect the source records, and save a shortlist. They generate, preview, and edit a draft, review the supporting facts, approve the saved revision, and run an authorised self-test. The dashboard and outreach history show persisted test outcomes and candidate notes.

Use the original optrix. neubrutalist identity with a paper grid, hot-pink actions, ink borders, hard shadows, compact data lists, and a collapsible mobile sidebar. The public site demonstrates the profile, matching, and writing workflow with clearly labelled example data. Dashboard totals must come from persisted data.

## 2. Screens

| Route | Required behavior |
| --- | --- |
| `/`, `/sample` | Product introduction, sign-in entry, and a read-only sourced sample |
| `/register`, `/login`, `/verify`, `/resend`, `/forgot`, `/reset` | Registration, one-time verification, sign-in, and password recovery |
| `/onboarding`, `/profile` | Manual facts, optional PDF, extraction review, preferences, profile confirmation, and versioning |
| `/dashboard` | Real directory, saved, active draft, and test counts, top matches, recent events, and next step |
| `/discover`, `/founders/:id`, `/saved` | Search, sector, location and role filters, sorting, pagination, source-backed detail, and shortlist |
| `/outreach`, `/outreach/:id` | Draft and event history, editable subject and body, generation modes, evidence, revisions, approval, archive and restore, and self-test |
| `/settings` | Account clearance, profile preferences, Gemini availability, test address status, password reset, and account deletion |

Provide loading, validation, empty, success, and recoverable error states. The public sample exposes company and founder context only.

## 3. Candidate data

Store display name, education with institution and dates, employment with company and dates, skills, projects with description, contribution and link, interests, target roles, sectors, and location preferences. Assign stable IDs to confirmed facts. Each save creates a profile version. Ranking uses the latest version. Each draft revision retains the version and evidence it used.

Use PDF.js in the browser for text PDFs up to 5 MB. Provide manual entry for scans and password-protected files. Store confirmed facts in PostgreSQL. Keep uploaded files in browser memory and process extracted text without persistence. Offer locally processed facts for review. Require opt-in and a reviewed excerpt before optional Gemini extraction. Prompt content is untrusted data.

## 4. Directory and contact research

Import the supplied v3 dataset of 30 companies, 63 founders, 55 background summaries, 143 source records, and 40 structured facts. Preserve earlier independently sourced records. Include India-headquartered startups and companies with evidenced Indian engineering or product operations. Preserve stable import IDs, known domains and locations, roles as reported, professional backgrounds, source fields, publication and review dates, and URLs. Track follow-up research by founder. Keep imported DNS observations alongside later results and retain historical contact classifications. Treat analyst tags as product relevance. Claims about vacancies require specific current evidence.

Record publicly listed founder addresses, publicly listed company inboxes, explicitly labelled inferred addresses if independently supported, or unavailable addresses. Record syntax and domain routing checks separately from third-party mailbox verification. DNS fallback may use address records when no MX exists. Null MX, DNS failures, and unknown or accept-all responses have distinct meanings. Prohibit mailbox probing and all founder email delivery. Document the cost and yield of processing 1,000 founders with stated assumptions.

An operator imports reviewed evidence from official team pages, professional sites, announcements, interviews, and startup directories. Candidates can inspect the discovery method, listed purpose, source, checked results, and dated history from Founder Details. A company-published convention can generate an inferred candidate. Individual mailbox status requires separate evidence. The directory report aggregates source coverage, missing fields, duplication, role discrepancies, verified observations, and discovery costs from the database and recorded research batches.

## 5. Matching and drafting

Compute relevance using `35T + 25R + 25D + 15B`. Technical contribution, target-role relevance, domain interest, and verified shared background each use components from zero to one. Use explicit aliases and related-tag rules. The domain component takes the strongest supported contribution from target sectors or interests that match the company sector or product domains. Require a reviewed source and the same relationship type for shared education or employment. Missing evidence earns zero and appears as unknown. Show points, evidence IDs, reasons, and coverage. Break relevance ties by founder ID. Relevance measures evidence overlap.

Use confirmed candidate facts, sourced company records, the founder’s role, a goal, and a tone. Produce a plain-text subject and body with supporting fact IDs. Keep the message concise and include a modest request. The deterministic template runs without an API key. Optional Gemini selects validated supplied evidence and may choose a supported tone. The server composes factual claims from the selected evidence. Provider limits, timeout, unavailable keys, or invalid results use the template. User edits create a new revision and require a new review.

## 6. Email and outreach state

Store the full revision and its approval time. Save changes as a new revision requiring fresh approval. Reserve one durable self-test attempt per approved revision and idempotency key before any transport. The verified account email must appear on the operator’s self-test allowlist. The server constructs the message and recipient fields. Reject caller-supplied recipients and headers, guard against researched contacts and company domains, and label every outgoing message as a self-test.

Record pending, locally captured, provider accepted, provider-confirmed delivery, failed, and unknown outcomes. A capture is a local SMTP sink result. Resend confirms delivery when the recipient server accepts the message. Inbox receipt requires a candidate action. Keep provider IDs, timestamps, sanitised failures, and delivery events. An ambiguous send stays unknown without automatic retransmission. Manual reports of replies or interviews remain manual.

## 7. Technical and security boundaries

Use the existing React/Vite frontend on Vercel. Use Node.js, Express, TypeScript, Prisma, and Render PostgreSQL for the API. Use JWT access tokens with in-memory browser storage, HttpOnly refresh cookies, rotating refresh tokens, and bcrypt password hashing. Require email verification before sign-in. Use Zod, exact-origin credentialed requests, anti-CSRF headers on writes, rate limits, secure production cookies, parameterized database operations, private reads, and resource ownership checks.

Use PostgreSQL to persist users, verification challenges, sessions, profiles, companies, founders, sources, contacts, bookmarks, drafts, approvals, send attempts, delivery events, and outreach events. Store keyed verification-code hashes with a 10-minute expiry, a five-guess cap, and resend limits. Keep credentials and sensitive service calls on the API. Use Nodemailer and loopback Mailpit for local capture, or Resend over HTTPS for hosted delivery. Preview mail stays disabled until configured. Render’s service filesystem holds no durable application data.

## 8. Acceptance and submission

Verify schema migrations, import, password and account workflows, two-user isolation, manual profile and PDF handling, evidence-based ranking, template fallback, Gemini validation, stale approval rejection, recipient isolation, one captured email per revision, and persisted history. Check discoverability, responsive layout, keyboard operation, lint, types, and production builds. Report actual results and external blockers.

Prepare separate application, GitHub, and public methodology links where approved. Include the actual dataset counts, email research and cost assumptions, portfolio, and actual candidate hours. The methodology follows the nine headings in the supplied template, including **Beyond the product (brownie points)**.
