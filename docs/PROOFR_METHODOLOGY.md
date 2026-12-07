# Methodology for optrix.

## Approach

The product follows a candidate from confirming their background to identifying a founder and preparing a reviewed draft. Discovery and drafting use evidence that candidates can inspect. The original React/Vite workspace supplied the shell, navigation pattern, cards, activity table, and SVG icon base. I adapted it to support persisted candidate workflows and an independently curated founder directory.

## Data sourcing

I merged the supplied v3 dataset of 30 companies, 63 founders, 55 background summaries, 143 source records, and 40 structured facts with earlier research. The resulting directory contains 34 companies, 70 founders, and 200 evidence records. The importer preserves stable IDs, source dates, and unavailable fields. I added six follow-up source reviews covering Appsmith, SuperKalam, and OkCredit. The OkCredit identity conflict remains marked for review. [Source inventory and dataset](DATA.md)

## Email-finding method

The combined directory has ten shared inboxes and six individual professional publications. Four individual publications are historical and one has an unknown publication date. The intake workflow stores the original context and classifies inferred candidates separately. The current directory has no inferred addresses. All seven domains previously inconclusive in the supplied data returned MX records on retry. Mailbox status remains unknown for all 16 published addresses. Tests use fictional self-test accounts and local capture. [Contact research details](DATA.md)

## Matching and personalisation

Matching weights technical overlap at 35, target roles at 25, industry interest at 25, and evidenced shared background at 15. The breakdown exposes matched tags, supporting sources, and evidence gaps. I reviewed five udaan facts for matching. Drafts can mention shared education or employment when the reviewed founder source and a confirmed candidate fact support the same relationship. The composer cites both records. Optional Gemini chooses supplied evidence and a supported tone. Candidate approval binds the exact saved revision before a self-test. [udaan founder profiles](https://udaan.com/about-us)

## Tools and AI used

I used Codex for implementation, documentation, and verification work. I reviewed public source pages for the seed records. PDF.js extracts browser-side text. The deterministic parser and templates work without credentials. The optional Gemini API uses a reviewed, consented excerpt or bounded candidate evidence, structured validation, a timeout, and a usage cap. The app generates no profile facts from model output until the candidate confirms them.

## Tech stack and architecture

The Vite frontend remains in the existing React project. The TypeScript Express API uses Zod and Prisma with PostgreSQL. Authentication uses signed JWT access tokens, rotating cookie-backed sessions, and bcrypt hashes. The browser uses a same-origin API proxy. The local sample endpoint returned a median of 11 ms across five warm requests. Vercel and Render configuration is prepared for approved deployment. Local tests captured mail through Nodemailer and Mailpit. The hosted option sends through EmailJS, relaying from a connected personal mailbox over HTTPS using a server-side private key, verified live on the deployed instance with real delivery to a fresh, non-preapproved address.

## Costs

Two earlier focused review batches took 80 seconds for ten shortlisted founders and found one individual professional address. At ₹300 per hour, that sample implies about ₹667 per 1,000 similarly targeted checks. The v3 pack separately models two, five, and ten minutes of full research per founder, or ₹10,000, ₹25,000, and ₹50,000 for 1,000 founders. It records no elapsed research time. Direct paid discovery and routing software spend was ₹0. The scenarios exclude infrastructure and general AI costs. [Cost assumptions](DATA.md), [Render free-tier limits](https://render.com/docs/free), [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing)

## Limitations and trade-offs

The supplied records vary in detail, role freshness, and contact purpose. Six published individual routes give about 8.6% combined coverage. The oldest publications, mailbox status, and unresolved identity information require separate evidence. Scanned CVs require manual entry. Local capture, provider acceptance, confirmed delivery, and manual receipt have separate states. Free hosted services can sleep or expire.

## Beyond the product (brownie points)

I would measure how candidate corrections change the rankings, add a source refresh queue with attribution review, and use opt-in candidate feedback to improve role and skill mappings. For network introductions, I would prioritize founder-controlled contact preferences, candidate consent, and explicit delivery controls.
