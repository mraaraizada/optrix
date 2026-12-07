# Independent Optrix evaluation

**Verdict: NOT READY FOR SUBMISSION**  
**Internal score: 79/100**  
**Evaluation date: 6 December 2026**

The core product worked locally with the production React bundle, Express, PostgreSQL 17, and real Mailpit capture. Two fictional candidates completed onboarding, one by uploading a text PDF and one by entering their background manually. Both discovered and saved a founder, approved an edited draft, captured exactly one self-test, and recovered their history after signing out and back in. Actual delivery to an authorised external inbox remains unverified. An accessible GitHub repository and a shareable methodology Google Doc are also still required.

The evaluation compared the implementation with the supplied Proofr handoff, the product requirements, and Mapped’s public profile-to-discovery-to-draft journey. The submission form could not be read through the available web tool. I could not independently verify any assignment text or FAQ amendments outside the supplied handoff. [Product requirements](PRODUCT.md), [Proofr submission form](https://tally.so/r/KplXXz), [Mapped](https://mpped.com/)

## Assignment compliance

| Requirement | Classification | Evidence |
| --- | --- | --- |
| Account creation, verification, and recovery | Fully implemented and verified | Two fictional accounts received six-digit codes in Mailpit. The API suite checked password recovery, session rotation, and account ownership. |
| Résumé upload | Fully implemented and verified | Uploaded a generated text PDF through the rendered profile form. The form rejected a file with an invalid PDF header. The Node DOM harness ran the bundled PDF.js worker on the main thread. Native browser worker startup remains a separate check. |
| Manual candidate profile | Fully implemented and verified | A separate fictional account entered a skill and preferences, saved its profile, and completed discovery through receipt. |
| Education, work, skills, and interests extraction | Fully implemented and verified | The synthetic PDF included these fields. PDF.js and extraction checks exercised suggestions, correction, and explicit confirmation. Raw PDF bytes stayed in the frontend. |
| Additional career preferences | Fully implemented and verified | Saved roles, sectors, interests, and a career objective. New rankings used the confirmed profile. |
| Real Indian startup and founder dataset | Fully implemented and verified | Imported 34 companies and 70 founders in a fresh database. Verified that reseeding preserved record IDs, counts, and the DNS history. Independently checked a small sample against official leadership pages. |
| Relevance-ranked recommendations | Fully implemented and verified | Frontend, mobile, and data profiles produced different first-ranked companies. Incomplete and irrelevant profiles earned zero overlap. |
| Individual founder profiles | Fully implemented and verified | Opened detail views through discovery and the shortlist, inspected structured source evidence, and used a founder record in the composer. |
| Professional contact discovery | Partially implemented | The database contains six published individual routes and ten shared inboxes. Four individual publications are historical, one has an unknown publication date, and 64 founders have no individual address. Validated evidence intake accepts documented patterns. The dataset currently contains zero inferred addresses. |
| Contact verification methodology | Fully implemented and verified | Checked real DNS routing and history. Fixture tests exercised null MX, missing mail routes, timeout, duplicate and source checks, and separately recorded mailbox evidence. Zero production mailboxes were independently verified. |
| Personalised email generation | Fully implemented and verified | Generated four usable template drafts against the sourced directory. Validated Gemini evidence selection and fallback using controlled responses. |
| Live Gemini integration | Implemented but not verified | The exercised contract validates evidence IDs and falls back on provider errors. A live Gemini credential and quota were unavailable. |
| Editable, persistent drafts | Fully implemented and verified | Edited and saved a revision in the React editor. Subsequent requests recovered the revision and provenance. |
| Explicit review and approval | Fully implemented and verified | Verified exact-revision approval, invalidation after editing, and stale or absent approval rejection. |
| Actual test delivery to an authorised personal inbox | Blocked by an external dependency | Mailpit captured real SMTP messages addressed only to the fictional account. Resend acceptance and delivery states passed controlled integration checks. Live sender configuration and verified inbox access are pending. |
| Outreach and activity tracking | Fully implemented and verified | Test attempt and user receipt remained visible after sign-out and sign-in. The self-test path preserved its own history state. |
| Low-cost operation | Fully implemented and verified | Matching, directory research, local capture, and draft creation ran without paid discovery, verification, email, or AI usage. |
| Reproducible project setup | Partially implemented | Locked dependency install, SQL migrations, repeat seeding, API compilation, and frontend build worked with the sandbox fallbacks described below. A fresh developer still needs the approved repository URL and the standard Prisma commands require a supported network and subprocess environment. |
| Research cost per 1,000 founders | Fully implemented and verified | The report computes a focused sample estimate and separately labels projected full-research scenarios. |
| Required methodology document | Partially implemented | The import-ready document includes all nine headings. The public-view Google Docs link is pending. |

## Verified workflows

### Product and accessibility

The rendered React journey exercised the public interactive demo, registration with an actual six-digit message in Mailpit, the authenticated sidebar, onboarding, search and discovery, founder details, contact evidence, shortlist, draft editor, approval, self-test, receipt, and sign-in persistence. The DOM checks also covered single-page sidebar selection, scroll reset, mobile menu closure, and the composer’s context focus action. The independent PDF and manual paths used different fictional accounts and a separate fixture database. The PDF runtime check used a main-thread worker shim for the DOM environment.

The supplied landing screenshot shows the original paper grid, ink borders, and focused product preview. Mapped starts with a direct proposition, then demonstrates background capture, ranked people, and reviewed emails. Optrix makes the same workflow understandable through an interactive, clearly fictional preview and keeps an independent identity and use case. The seven workspace sections share one navigation shell. The denser match and contact sections would benefit from a visual pass on small screens. [Optrix landing screenshot](assets/optrix-home.png), [Mapped public product pages](https://mpped.com/)

Chromium failed to start with `spawn EPERM`. No new browser screenshots, pixel measurements, clipping checks, or keyboard-only visual audit could be collected. The automated browser suite now specifies 320, 375, 390, 430, 768, 1024, 1440, and 1920 pixels and includes valid and invalid upload, sign-out, sign-in, and persistence. Its physical layout assertions remain pending. [Browser test](../tests/browser.mjs)

### Directory and contact evidence

| Measure | Observed result |
| --- | --- |
| Imported entities | 34 startups, 70 founders, 17 sectors, 200 evidence records, 80 distinct source URLs |
| Source coverage | 34 companies and 70 founders had an associated source record |
| Background and profile coverage | 62 founders with a background, six with a professional profile link, three companies with no city recorded |
| Reviewed structured evidence | 40 structured facts, five eligible for shared-background matching after review, 22 eligible for review and outstanding |
| Identifier and relationship integrity | Zero duplicate domains, duplicate founder identities, duplicate email addresses, or invalid contact relationships in the report |
| Directory contact records | 87 total, including availability entries. Six individual addresses, ten shared inboxes, zero inferred addresses |
| Publication freshness | Four individual addresses marked historical and one with an unknown publication date |
| Fresh routing checks | 16 addresses across 12 domains returned MX routes. All seven retry targets returned valid routing. Ten supplied DNS observations remained separate |
| Individual mailbox evidence | Zero independently verified, zero rejected with evidence, and 16 unknown |
| Identity and role caution | One unresolved OkCredit identity conflict. The seeded report labelled all 70 current roles as lacking independent confirmation |

Spot checks confirmed that Razorpay currently reports Harshil Mathur as CEO and Shashank Kumar as managing director. BrowserStack’s public leadership page reports Ritesh Arora as CEO and Nakul Aggarwal as CTO. The spot checks establish the cited company statements and leave the wider directory’s role freshness open. Research used published professional sources and passive DNS. No mailbox probing or founder sends occurred. [Razorpay leadership](https://razorpay.com/newsroom/leadership-team/), [Razorpay corporate governance](https://razorpay.com/investor-relations/governance/), [BrowserStack leadership](https://www.browserstack.com/company)

### Matching and generation

| Confirmed fictional profile | First company | Score | Evidence coverage | Founders with some overlap |
| --- | --- | ---: | ---: | ---: |
| Frontend with React and TypeScript | Appsmith | 85 | 85 | 68 of 70 |
| Mobile with Kotlin and Android | CashBook | 50 | 85 | 57 of 70 |
| Data engineering with SQL and Python | Sarvam AI | 85 | 85 | 58 of 70 |
| Unrelated marine survey profile | No positive match | 0 | 85 | 0 of 70 |

List and detail responses agreed on score, reasons, and supporting IDs. An incomplete profile produced zero score and zero coverage. The unrelated profile had available evidence but no overlap. Ranking credits explicit skills, role tags, sector or interest, and reviewed evidence of a shared institution or employer. Free-form career objectives and project descriptions do not count directly toward rank. The draft composer can cite confirmed projects. Relevance measures evidence overlap.

Four no-key drafts were 58–60 words. They used the candidate’s confirmed information and a sourced company fact. Every cited fact ID existed in the saved revision, and none of the four fictional profiles generated an unsupported shared background. Separate tests checked a positively supported shared education fact. Candidate terms stayed out of the Gemini draft evidence payload, and the provider could select only known IDs and a supported tone. Boilerplate and tied scores remain visible in some drafts and recommendations.

### Email and security

The integration suite verified unverified sign-in rejection, activation and resend behaviour, password reset, refresh rotation, cross-account ownership, stale profile writes, and exact-revision approval. It confirmed that attempts to supply additional recipient fields are rejected, unsigned requests require authentication, wrong browser origins fail, and parallel send requests result in a single accepted local attempt. Configuration errors and a simulated reservation failure produced explicit failures. Controlled Resend responses exercised acceptance, confirmation, rejection, and unknown outcomes.

The local capture contained exactly the test account in the SMTP envelope and visible recipient list. The history showed capture and the candidate’s receipt action. External provider acceptance, recipient-server delivery, and personal inbox receipt remain separate states. Logging inspection found request IDs and error categories without credentials, raw résumé text, or email bodies in the exercised error output.

The review covered Zod input contracts, exact origin and write-header checks, authentication and send rate limits, hashed expiring verification challenges, bcrypt, rotating server-side sessions, parameterised Prisma queries, React text rendering, PDF size and type limits, current CSP rules, and AI consent. These are source-review and ordinary contract-test results. They do not establish the security of a hosted environment.

## Engineering, performance, and cost

- The React/Vite workspace and Express/TypeScript API use a same-origin proxy. Prisma models and six SQL migrations support PostgreSQL. Versioned profiles and drafts, transactional approval, and durable send reservations preserve workflow integrity. Hosted Vercel, Render, Gemini, and Resend accounts were outside the verified local environment.
- The production frontend build reported about 314 kB entry JavaScript before gzip and 94.6 kB after gzip. CSS was about 7.2 kB gzipped. The lazy PDF parser was about 115 kB gzipped and the separate worker about 1.05 MB uncompressed. There was no browser trace to quantify startup, font rendering, or interaction latency.
- Twenty-four sequential authenticated requests to the warmed local directory produced a 30 ms median and 34 ms p95. The default 12-item page was about 54 kB before compression and the public sample about 9.5 kB. The directory ranks the full filtered set in memory before returning a page. At 70 records this was adequate. Production latency, concurrent capacity, and query plans for a larger directory remain unmeasured.
- Local evaluation incurred no paid provider charges. Two recorded focused research batches took 80 seconds across ten shortlisted founders, yielding one individual publication. That observed sample implies roughly ₹667 per 1,000 similarly scoped checks at ₹300/hour. The broader planning scenarios assume 2–10 minutes per founder and imply ₹10,000–₹50,000 in labour. Neither is a price per verified mailbox. [Research cost model](DATA.md)
- Render’s free service sleep, PostgreSQL expiry, and managed SMTP port restrictions affect reviewer availability. Resend advertises a free plan and applies testing-sender restrictions. Vercel Hobby eligibility and Gemini quota depend on the deploying account. Local Mailpit is available without an API key. [Render free plans](https://render.com/docs/free), [Resend pricing](https://resend.com/pricing), [Resend testing-sender rules](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain), [Vercel Hobby](https://vercel.com/docs/plans/hobby)

## Issues and resolutions

| ID | Severity | Area and reproduction | Resolution and retest |
| --- | --- | --- | --- |
| EVAL-01 | P0 | Authorised personal inbox. Complete an approved self-test through the available local deployment. The observed message goes to Mailpit and there is no evidence of external inbox receipt. | **Open, external dependency.** Enable an authorised live sender and confirm one delivery in the owner’s personal inbox. Mailpit and provider-state fixture checks passed. |
| EVAL-02 | P1 | Submission access. Inspect Git history, staged state, remotes, and the submission checklist. The branch is unborn, the index is empty, no remote is configured, and no methodology sharing URL exists. | **Open.** Publish the approved files and share the methodology after owner approval. The candidate tree and local Markdown were inspected. The configured Render hostname did not establish a live deployment. |
| EVAL-03 | P1 | Dependency maintenance. Compare pinned Nodemailer 7.0.11 against the maintainer’s supported line. Release 10.6.3 contains security fixes unavailable on the pinned line. | **Partially mitigated.** SMTP now passes a structured header recipient and pins the envelope to the same validated address. Existing plain-text handling and disabled file/URL access limit exposure. Transport regression passed. The official package download failed with `ENOTCACHED` and then `ECONNREFUSED`. Upgrade the dependency and rerun SMTP tests before exposure. [Nodemailer security policy](https://github.com/nodemailer/nodemailer/security/policy), [Nodemailer releases](https://github.com/nodemailer/nodemailer/releases) |
| EVAL-04 | P1 | Matching. Enter FinTech as a target sector and Testing as an interest, then score a sourced testing-tools company. The old scorer discarded interests whenever a sector was present. | **Fixed.** Use the stronger supported sector or industry-interest contribution while preserving the 25-point cap. The new unit test and the real-directory ranking checks passed. |
| EVAL-05 | P1 | Browser evidence. Run the Playwright suite with installed Chromium. Launch fails with `spawn EPERM` before any viewport assertion. | **Open, environment.** The browser suite covers all requested widths. Run it and inspect representative screenshots on a browser-enabled machine. The DOM workflow passed. |
| EVAL-06 | P1 | Environment reproducibility. Run `npm run build` and `npm run db:migrate` with the standard Prisma CLI. The binary download failed and the local engine subprocess was denied. | **Open, environment.** API compilation passed with the generated native client, all migration SQL applied to clean PostgreSQL, and the seed passed twice. Rerun standard commands in an unrestricted setup. |
| EVAL-07 | P2 | Personalisation. Confirm an unrelated role first and an evidenced matching role second, then generate a draft. The earlier template used the first role. | **Fixed.** Draft evidence orders matched roles first. The PostgreSQL integration uses two roles and verifies the relevant one in the subject. |
| EVAL-08 | P2 | Contact evidence. An inferred contact with a later mailbox finding displayed a hard-coded “unknown” message below the recorded finding. The research page also used ambiguous labels for address-level routing counts. | **Fixed.** The inferred note points to the independent mailbox evidence. Routing labels explicitly count addresses. Frontend build and contact/report navigation passed. The database fixture covered inferred intake and separate mailbox evidence. |
| EVAL-09 | P2 | Data freshness. Run the quality report and inspect its source dates, profile links and unresolved records. Individual contact coverage is 6 of 70, and one identity conflict remains open. | **Open.** Keep the historical, missing, and conflict disclosures. Review current roles and additional public-source evidence as research permits. Four official role statements were spot-checked. |
| EVAL-10 | P2 | Product performance. Request a default page from a populated directory. The response includes evidence-heavy objects, and each request ranks the filtered set before pagination. | **Open at scale.** Keep the current strategy for the evaluated dataset size. Profile a larger sample before introducing a compact list projection or cached ranking. Local measurements are recorded above. |
| EVAL-11 | P2 | AI provider confidence. Request a draft with the optional live provider in a fresh setup. No verified Gemini credential and quota were available. | **Open, external dependency.** No-key and controlled valid, invalid, and unavailable responses passed. A consented live call still needs an authorised provider account. |
| EVAL-12 | P3 | Writing quality. Compare several similarly ranked founders. Fallback drafts repeat a standard opening, and company-level ties separate founders only when reviewed evidence differs. | **Open.** Use the available tone, goal, and editor controls. Extend source-backed phrasing and tie-break evidence when more reviewed facts are available. |

## Executed checks

| Check | Result |
| --- | --- |
| `npm ci --offline --ignore-scripts` on a separate manifest copy | Passed. 250 locked packages installed. |
| `npm run lint` and `npm run typecheck` | Passed. |
| `npm test` | 17 unit tests passed. |
| `npm run test:integration` | Passed against the isolated PostgreSQL test database and loopback SMTP sink. |
| `npm run build:web` and API TypeScript emission | Passed. API emission used a generated Prisma client. |
| `npm run build` and `npm run db:migrate` | Standard Prisma pipeline blocked by network or engine process permissions. |
| Six migration SQL files, `npm run audit:data`, and repeat seeding | Passed on clean PostgreSQL 17 using `psql` for migration execution. A reseed after DNS verification preserved IDs and counts for companies, founders, sources, contacts, facts, and routing observations. |
| `npm run contacts:dns` and `npm run report:data` | Passed. Verified current routing observations and reported mailbox uncertainty. |
| Four candidate API rankings and drafts on the sourced dataset | Passed in an isolated database. Candidate fixtures were removed after the run. |
| Production-bundle DOM workflow and Mailpit | Both fresh fictional profile paths passed including upload or manual entry, sign-in persistence, and exactly one captured self-test per account. |
| `npm run test:e2e` | Blocked at Chromium launch. |
| Dependency advisory review | Offline `npm audit` returned zero results. No current registry-backed scan was possible. The independently verified Nodemailer advisory and unsupported version remain open. |
| Live application and external integrations | Local frontend, API health, and Mailpit responded with 200. No public reviewer URL, verified live Gemini call, or external inbox receipt was available. |

## Scorecard

This score uses the requested internal rubric. Proofr provides no score in this report.

| Category | Earned | Available | Basis |
| --- | ---: | ---: | --- |
| Assignment compliance | 12 | 15 | Core features demonstrated. External inbox and submission materials remain outstanding. |
| End-to-end functionality | 16 | 20 | Two local journeys completed, with realistic account capture and durable state. External and browser execution gaps remain. |
| Dataset credibility and contact intelligence | 15 | 20 | Audited relationships and strong evidence distinctions. Sparse individual contact and role freshness limit coverage. |
| Matching and personalisation | 13 | 15 | Adapted ranking verified across profiles and safe fallback drafts. Limited evidence, tied scores, and live AI verification reduce the score. |
| UI/UX and responsiveness | 7 | 10 | Coherent branded flow, working navigation, and useful preview. Physical viewport coverage and full accessibility testing remain open. |
| Engineering, architecture, and security | 8 | 10 | Strong ownership, approval, and transport tests. Dependency maintenance and host verification remain. |
| Cost efficiency and product judgment | 5 | 5 | Credential-free core, clear research assumptions, and constrained email scope. |
| Documentation and reproducibility | 3 | 5 | Strong local material and lockfile. Standard setup verification and published reviewer links remain open. |
| **Total** | **79** | **100** | **The score reflects observed evidence and unresolved checks.** |

## Submission checklist

| Deliverable | Status |
| --- | --- |
| GitHub URL | Pending publication of the reviewed candidate tree. No staged changes or reachable Git history were present. |
| README and local setup | Present. Installation, design preview, configuration, data, testing, and deployment instructions are documented. [README](../README.md) |
| Dataset and sourcing evidence | Present and audited. [Data and research](DATA.md) |
| Working application | Local demo verified with PostgreSQL and Mailpit. A hosted app is optional under the supplied handoff. [Deployment setup](DEPLOYMENT.md) |
| Methodology Google Doc | Nine-section Markdown ready for import. A signed-out viewer link still needs to be verified after sharing. [Proofr methodology](PROOFR_METHODOLOGY.md) |
| Test evidence | Actual outcomes and the scope of each check are recorded above. [Test instructions](TESTING.md) |
| Sensitive material | The 92-file candidate path scan found no recognised credential patterns and validated 44 relative documentation links. The branch has no history to scan. Rotate provider keys previously shared outside the repository before configuring a real sender or AI provider. |
| Final form | Requires the GitHub and methodology links and the candidate’s own submission information. [Submission checklist](SUBMISSION.md) |

**NOT READY FOR SUBMISSION.** The local evaluation demonstrates the core workflow and honest delivery tracking. External inbox receipt and required reviewer links are still outstanding. The dependency, Prisma, and browser checks must also be completed before claiming public release readiness.
