# Test optrix.

Install the workspace and generate Prisma before running checks.

## Build and unit checks

```sh
npm run lint
npm run typecheck
npm test
npm run audit:data
npm run build
```

The unit suite covers skill aliases, frontend, mobile and data profiles, reviewed background matching by relationship type, CV text extraction and profile suggestions, PDF input validation, Gemini plan validation, no-key fallback, recipient controls, and transport outcomes. DNS unit tests inject records and failures for null MX, mixed MX, no route, address fallback, NXDOMAIN, and timeout.

Use `npm run audit:data` to validate the v3 production inputs. On a separate directory QA database, migrate and seed twice. Compare stable company, founder, source, contact, and structured-fact IDs between runs, and check that routing snapshots and account records remain intact. Run `npm run contacts:dns` and inspect the aggregate report to confirm that the supplied failed attempts and live results are recorded separately.

## API integration

1. Create an isolated PostgreSQL database named `startupreach_test`.
2. Configure `DATABASE_URL` for that database and apply `npm run db:migrate`.
3. Copy `apps/api/.env.test.example` to `apps/api/.env.test` and set its isolated URL.
4. Run `npm run test:integration`.

The suite starts an in-process loopback SMTP sink. It records real SMTP envelopes and message bytes using fictional accounts. It checks activation, ownership, profile versioning, evidence-backed contact intake, repeated DNS checks, mailbox evidence, draft approval, recipient validation, duplicate prevention, and receipt. A controlled Resend HTTP double exercises acceptance, confirmed delivery, configuration rejection, and provider errors. A database reservation failure confirms the provider call follows commit.

## Browser journey and Mailpit

1. Create a PostgreSQL database named `startupreach_e2e`. Point `DATABASE_URL` at it, apply migrations, and run `npm run seed:e2e` to insert the fictional directory. Start the app and Mailpit capture with a fictional `.test` address on `TEST_EMAIL_ALLOWLIST`.
2. Install the browser with `npx playwright-core install chromium` or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to a compatible local binary.
3. Set `E2E_OPERATOR` if you changed the example test address. Set `E2E_BASE_URL` and `E2E_MAILPIT_URL` for other loopback ports.
4. Run `npm run test:e2e`.

The browser test needs a fresh local database or a new fictional allowlisted operator. It covers signup and code verification, invalid and valid PDF upload, profile review, founder discovery, historical contact evidence, drafting, approval, Mailpit capture, and persistence after signing in again. It checks page overflow at 320, 375, 390, 430, 768, 1024, 1440, and 1920 pixels. For additional file checks, upload a scanned and an oversized PDF and confirm the manual-entry hint and size rejection. Tab through the sidebar, filters, editor, and settings dialog.

## Submission verification

ESLint, TypeScript checking, 17 unit tests, PostgreSQL integration, the dataset audit, and the frontend production build passed. An isolated copy of the dependency manifests also passed locked installation from the npm cache with lifecycle scripts disabled.

The signup regression check verified a new account through Mailpit using an address outside the self-test allowlist. Self-test delivery remained restricted.

All six migration files applied to a fresh PostgreSQL 17 database through `psql`. Two seed runs returned 34 startups, 70 founders, and 200 source records. Two DOM-based journeys used the production frontend, the API, PostgreSQL, and Mailpit to verify PDF and manual profiles, founder discovery, draft approval, one captured self-test per fictional account, and sign-in persistence. The PDF test used the bundled PDF.js worker on the main thread.

The verification environment blocked the Prisma CLI and Chrome subprocesses. API compilation passed with the generated Prisma client. Browser rendering, physical viewport checks, and external inbox delivery remain pending. [Independent evaluation](EVALUATION.md)
