# Deploy optrix.

Use these steps after the owner approves public hosting. The repository contains a Render Blueprint and Vercel routing configuration. The application and database can be deployed without adding a paid integration.

## Render API and PostgreSQL

1. Push the repository and lockfile to an approved GitHub repository.
2. Import `render.yaml` as a Blueprint. Review the free web service, PostgreSQL version, region, internal connection, and access list before applying it.
3. Set `APP_ORIGIN` to the approved HTTPS frontend origin. Keep the database connection string on Render. The Blueprint obtains the internal URL from the same-region database. [Render connection strings](https://render.com/tutorials/postgres-on-render/connection-strings)
4. Run the first deploy. The build generates the Prisma client and compiles TypeScript. The start command applies migrations and starts Express on Render’s `PORT`.
5. From an authorised operator terminal on a permitted connection, set `DATABASE_URL` to the intended PostgreSQL URL, then run `npm run db:migrate`, `npm run seed`, and `npm run contacts:dns`. Use TLS for an external connection and restrict database network access again after import. Run the seed when updating the directory.
6. Verify `GET /health` on the assigned Render HTTPS URL. Verify `GET /api/sample` returns sourced company records, and a protected endpoint returns 401 without authentication.

Render’s free web service spins down after 15 minutes idle and may take around a minute to resume. The service filesystem is ephemeral. Free PostgreSQL instances expire after 30 days, and their retention and quota limits matter to reviewer access. Render blocks outbound SMTP ports 25, 465, and 587 for free web services. The Blueprint leaves email disabled until Resend is configured over HTTPS. Local Mailpit provides a capture workflow. [Render free-tier limits](https://render.com/docs/free)

## Vercel frontend

1. Import the GitHub repository into Vercel using the repository root and Vite preset. The static output is `dist`.
2. Replace the destination host in `vercel.json` with the actual Render HTTPS host if its assigned name differs. Leave `VITE_API_URL` empty so browser requests and refresh cookies use same-origin `/api`.
3. Deploy. Set Render’s `APP_ORIGIN` to the exact Vercel URL. List any explicitly approved alternative origins in `ALLOWED_ORIGINS`.
4. Verify the landing page, sourced sample, SPA deep links, security headers, and API proxy. When account email delivery is enabled, verify signup codes, password reset links, session refresh, ownership, profile persistence, and drafts from the final origin.

Vercel Hobby is intended for personal or non-commercial use. Check current account limits before using it for this assignment. If a cold-start probe returns a gateway error, wait for the Render health check and retry the read. The API client handles transient availability errors and leaves delivery operations under explicit candidate control. [Vercel terms](https://vercel.com/legal/terms), [Vercel limits](https://vercel.com/docs/limits)

## Optional provider setup

Set `GEMINI_API_KEY` only on Render. The default model is `gemini-3.5-flash-lite`. Verify current model access, free quota, and data use in your project before enabling it. The default limit is 20 requests per process per UTC day. The server uses an eight-second timeout and deterministic fallback. The user approves each transfer of a reviewed CV excerpt or candidate evidence. [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing), [Gemini terms](https://ai.google.dev/gemini-api/terms)

### Resend hosted verification and self-tests

1. In a Resend account you own, create a sending key and set it as `RESEND_API_KEY` in Render. Keep provider keys in backend environment settings.
2. Set `EMAIL_PROVIDER=resend`, `EMAIL_TEST_MODE=true`, and `EMAIL_FROM` using an authorised sender such as `optrix. <onboarding@resend.dev>`. Resend’s testing domain only accepts delivery to the email on the Resend account. Use an independently verified sending domain for other authorised addresses. [Resend testing-domain rules](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)
3. Put authorised self-test addresses in `TEST_EMAIL_ALLOWLIST`. Set `AUTH_EMAIL_ALLOWLIST` separately for restricted signup. If `EMAIL_FROM` uses a verified sending domain, set `AUTH_EMAIL_ALLOWLIST=` to allow public signup. The Resend test sender still requires its account address in the allowlist. With `AUTH_EMAIL_ALLOWLIST` omitted, account email follows the self-test allowlist. [Resend testing-domain rules](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)
4. For **Check delivery status**, supply a key that can retrieve sent messages. If `RESEND_API_KEY` is sending-only, configure `RESEND_STATUS_API_KEY` separately. A sending-only setup can record acceptance. [Resend API key permissions](https://resend.com/changelog/new-api-key-permissions), [Retrieve sent email](https://resend.com/docs/api-reference/emails/retrieve-email)
5. Register with a mailbox you control, enter the code, complete the profile, and approve a saved draft. Send one self-test. Inspect its provider acceptance, check delivery from the draft, and confirm receipt after opening the message. Verify the activity history from the dashboard.

The free plan is suitable for a small reviewer test. Check the current quota before enabling the route. If no hosted provider is configured, use the local PostgreSQL and Mailpit workflow in the README. [Resend pricing](https://resend.com/pricing)

### Authorised local SMTP

Use Mailpit for the default evaluator setup. For real SMTP from a permitted local network, remove `EMAIL_PROVIDER` and `AUTH_EMAIL_PROVIDER` from the backend environment. Set `EMAIL_MODE=smtp` and `AUTH_EMAIL_MODE=smtp`, then enter the authorised SMTP host, port, sender, username, and password. Use `SMTP_SECURE=true` for implicit TLS. With `SMTP_SECURE=false` the backend requires STARTTLS for the authorised SMTP transport. Keep `EMAIL_TEST_MODE=true` and configure only self-owned addresses in `TEST_EMAIL_ALLOWLIST`.
