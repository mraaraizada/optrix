# optrix.

**Intelligence meets opportunity.**

![Optrix homepage with its pink bolt logo and an interactive founder discovery preview](docs/assets/optrix-home.png)

Optrix helps students and early-career candidates find relevant Indian startup founders 

Built for the Proofr Founding Full-Stack Technology Internship assignment. You can review the complete workflow locally with PostgreSQL and Mailpit. Draft generation works without an AI provider key. 

## About the project

- **Build a profile.** Enter your background manually or extract candidate details from a text-based PDF. Review and confirm the details before using them for matching.
- **Discover and save founders.** Filter by sector, location, and role. Inspect relevance scores, score contributions, documented background, and sources.
- **Review contact evidence.** See when an address was published, whether its domain advertises mail routing, and which mailbox evidence is available. Historical addresses retain their publication context.
- **Write a tailored introduction.** Generate an editable draft from confirmed profile details and documented founder information. Inspect its sources and keep a revision history.
- **Test delivery safely.** Approve a saved revision and send one self-test to your authorised account address. Review the result in **Outreach**.

The public landing page includes an interactive demo with fictional data. The **Sample directory** displays sourced records from the seeded database. [Data inventory and research methods](docs/DATA.md)

## Built with

| Layer | Technology |
| --- | --- |
| Frontend | React, Vite, React Router, PDF.js |
| API | Node.js, Express, TypeScript, Zod |
| Identity | bcrypt password hashes, JWT access tokens, rotating browser sessions |
| Data | PostgreSQL 17, Prisma |
| Draft generation | Deterministic templates, optional Google Gemini |
| Email | Nodemailer and Mailpit locally, optional Resend for hosted delivery |
| Deployment configuration | Vercel frontend, Render API and PostgreSQL |

## Prerequisites

- Node.js 22.14 or later in the Node 22 series, with npm.
- Docker with Compose, or local PostgreSQL 17 and Mailpit on the ports in the environment template.
- Network access during installation so Prisma can download its platform engine.

## Install and run locally

### 1. Create the environment files

From the repository root, copy both environment templates on macOS or Linux.

```sh
cp .env.example .env
cp apps/api/.env.example apps/api/.env
```

In Windows PowerShell, use these equivalent commands.

```powershell
Copy-Item -LiteralPath .env.example -Destination .env
Copy-Item -LiteralPath apps/api/.env.example -Destination apps/api/.env
```

Add `STARTUPREACH_LOCAL_DB_PASSWORD` to the root `.env` for Docker Compose. In `apps/api/.env`, replace `CHANGE_LOCAL_PASSWORD` in `DATABASE_URL` with the same password. URL-encode characters that have a special meaning in connection strings.

Generate a local signing secret and save the output as `JWT_SECRET` in `apps/api/.env`.

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

### 2. Start PostgreSQL and Mailpit

Run Compose from the repository root.

```sh
docker compose up -d
docker compose exec -T postgres pg_isready -U startupreach -d startupreach
```

Wait for PostgreSQL to report that it is accepting connections. The default local ports are `5432` for PostgreSQL, `1025` for Mailpit SMTP, and `8025` for the Mailpit inbox.

### 3. Install dependencies and import the directory

```sh
npm ci
npm run generate -w apps/api
npm run db:migrate
npm run audit:data
npm run seed
npm run dev
```

The seed imports the v3 directory and supplemental research. You can rerun it to update an existing installation. If you prefer separate terminals, use `npm run dev:api` and `npm run dev:web`.

- Open the app at [localhost:5173](http://localhost:5173).
- Confirm that the database is reachable at the [API health endpoint](http://localhost:4000/health).
- Open the [Mailpit inbox](http://127.0.0.1:8025) for verification codes and self-tests.

## Try the workflow

1. Select **Get started** and register with `candidate@example.test`, the fictional address in the default local configuration.
2. Open Mailpit and copy the six-digit verification code. Enter the code and your signup password in Optrix.
3. In **My profile**, import a text-based PDF or enter your background manually. Review your details, set preferences, and confirm your profile.
4. Open **Discover founders**. Select a founder to see the match breakdown, professional background, source records, and contact evidence.
5. Generate an introduction. In **Email drafts**, review the evidence, edit the message, and save and approve the revision.
6. Select **Send self-test**, open the message in Mailpit, and confirm receipt. Check the event in **Outreach**.

### Matching and test delivery

Matching gives 35% of the score to technical relevance, 25% to target-role alignment, 25% to industry interest, and 15% to reviewed shared background. A shared education or employment match requires confirmed candidate details and supporting founder evidence. [Matching methodology](docs/PROOFR_METHODOLOGY.md#matching-and-personalisation)

The application reserves email delivery for self-tests. The API selects the signed-in user's verified address from the configured allowlist and binds approval to the exact saved revision. Editing the draft clears its approval. The activity history distinguishes local capture, provider acceptance, and confirmed delivery. [Draft and email API](docs/API.md#draft-and-outreach-endpoints)

## Project structure

```text
optrix/
├── src/                      React landing page, workspace, and API client
├── apps/api/
│   ├── src/                  Express API, matching, drafts, and delivery
│   ├── prisma/               PostgreSQL schema and migrations
│   └── test/                 Unit and integration tests, fictional fixtures
├── data/
│   └── directory-v3/         Founder data, evidence, and matching references
├── docs/                     Product, API, research, and deployment guides
├── scripts/                  Local development launcher
├── tests/                    Browser workflow tests
├── compose.yaml              Local PostgreSQL and Mailpit
├── render.yaml               Render API and PostgreSQL Blueprint
└── vercel.json               Frontend build and same-origin API routing
```

```mermaid
flowchart LR
    Browser["React workspace"] -->|Same-origin API requests| API["Express API"]
    API -->|Prisma| DB["PostgreSQL"]
    API -->|Approved self-test| Mail["Mailpit or Resend"]
    API -.->|Optional with consent| Gemini["Gemini"]
```

### API endpoints

| Endpoint | Purpose |
| --- | --- |
| `GET /health` | Check database readiness |
| `GET /api/sample` | Browse public, sourced company records |
| `GET /api/founders` | Filter and rank founder profiles |
| `GET /api/founders/:id` | Inspect a founder, match breakdown, and contact evidence |
| `POST /api/drafts` | Generate a draft for a founder |
| `POST /api/drafts/:id/approve` | Approve the current saved revision |
| `POST /api/drafts/:id/test` | Send or retrieve a reserved self-test |
| `GET /api/outreach/events` | Review draft and delivery activity |

Founder search, drafts, and outreach history require authentication. [Full API reference](docs/API.md)

## Environment variables

| Variable | Where to set it | Purpose |
| --- | --- | --- |
| `STARTUPREACH_LOCAL_DB_PASSWORD` | Root `.env` | Password used by local Compose PostgreSQL |
| `DATABASE_URL`, `JWT_SECRET` | API environment | Database connection and session signing |
| `APP_ORIGIN` | API environment | Exact frontend origin for requests and account links |
| `EMAIL_PROVIDER`, `EMAIL_TEST_MODE`, `TEST_EMAIL_ALLOWLIST` | API environment | Self-test transport and eligible addresses |
| `AUTH_EMAIL_PROVIDER`, `AUTH_EMAIL_ALLOWLIST` | API environment | Optional account email provider and signup allowlist |
| `MAILPIT_INBOX_URL` | API environment | Loopback inbox link shown during local signup |
| `RESEND_API_KEY`, `EMAIL_FROM` | API environment | Optional hosted delivery key and authorised sender |
| `GEMINI_API_KEY` | API environment | Optional assistance with reviewing résumé excerpts and composing drafts |

Keep API credentials in the backend environment. The [API template](apps/api/.env.example) documents the local defaults and optional provider settings.

## Tests and data checks

```sh
npm run lint
npm run typecheck
npm test
npm run audit:data
npm run build
```

Run PostgreSQL integration and browser tests against separate databases with fictional fixtures. The browser suite covers the signup-to-self-test workflow and responsive layouts. [Test setup and verification status](docs/TESTING.md)

## Deployment

- **Render.** Import `render.yaml` to configure Express and PostgreSQL. Set the approved `APP_ORIGIN`, deploy, and seed against the intended database.
- **Vercel.** Import the repository root with the Vite preset. Use the configured `/api` rewrite and set it to the actual Render API hostname.
- **Hosted email.** Configure Resend and the authorised addresses on the backend when hosted verification and self-tests are needed.

See the [deployment guide](docs/DEPLOYMENT.md) for environment settings, provider configuration, and smoke checks.

## Known limitations

- The directory represents a curated sample of Indian startups. Historical publications and unresolved founder details remain labelled with their evidence status.
- Résumé extraction supports text-based PDFs. Scanned résumés require manual entry.
- The local reviewer workflow captures test messages in Mailpit. Hosted verification and self-tests require an authorised email provider.

Use the local setup to evaluate this submission. A verified public application URL and the Google Docs methodology sharing link are pending. [Submission checklist](docs/SUBMISSION.md)

## Documentation

| Guide | What it covers |
| --- | --- |
| [Product requirements](docs/PRODUCT.md) | Candidate journey and project scope |
| [API reference](docs/API.md) | Routes, payloads, and errors |
| [Database guide](docs/DATABASE.md) | Schema, ownership, and migrations |
| [Data and contact research](docs/DATA.md) | Sources, contact classifications, and costs |
| [Proofr methodology](docs/PROOFR_METHODOLOGY.md) | Research, design decisions, and limitations |
