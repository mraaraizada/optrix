# API reference for optrix.

The Express API returns JSON. Successful responses wrap their payload in `data`. Errors contain `error.code` and `error.message`. The health endpoint returns a 200 when PostgreSQL responds and a 503 when it is unavailable.

## Requests

- The browser uses the same-origin `/api` proxy. Write requests carry the configured `Origin`, `X-StartupReach-CSRF: 1`, and an application/json body. Use `{}` for writes without fields.
- Protected routes use `Authorization: Bearer ACCESS_TOKEN`. Keep the access token in memory. Rotate the HttpOnly refresh cookie using `/api/auth/refresh`.
- Responses include `X-Request-Id`. Share this ID when reporting an error. Avoid sharing access tokens, cookies, or request bodies that contain personal data.
- Common status codes include 400 for validation, 401 for expired or missing authentication, 403 for disallowed actions, 404 for a missing or inaccessible resource, 409 for stale edits or conflicts, 429 for rate limits, and 503 for unavailable dependencies.

## Public and session endpoints

| Method and path | Input and result |
| --- | --- |
| GET `/health` | Database readiness and minimal status |
| GET `/api/config` | Account email, optional loopback Mailpit inbox link, Gemini, and self-test availability |
| GET `/api/sample` | Up to 12 source-backed company records without contact data |
| POST `/api/auth/register` | `name`, `email`, and `password`. Requests a six-digit code |
| POST `/api/auth/resend-verification` | `email`. Requests a fresh code subject to cooldown and issuance limit |
| POST `/api/auth/verify` | `email`, `code` as a six-character string, and signup `password`. Verifies the address and starts a session |
| POST `/api/auth/login` | `email`, `password`. Returns a JWT and rotates the browser into a new session |
| POST `/api/auth/forgot` | `email`. Requests a reset link for an eligible account |
| POST `/api/auth/reset` | `token`, `password`. Replaces the password and revokes sessions |
| POST `/api/auth/refresh` | Refresh cookie. Replaces it and returns a JWT and account summary |
| POST `/api/auth/logout` | Refresh cookie. Revokes the associated session and clears the cookie |
| GET `/api/auth/me` | Account ID, verified email, and verification status |
| DELETE `/api/auth/account` | Current `password`. Deletes the account and private records |

Registration, verification resend, and reset requests return a generic 202 for eligible addresses. A code expires after 10 minutes or five wrong code entries. Resends have a one-minute cooldown and a five-code hourly window per account. Existing unexpired legacy verification links still support `token` and `password` for legacy registrations. Account delivery availability is exposed by `GET /api/config`.

## Candidate and discovery endpoints

| Method and path | Input and result |
| --- | --- |
| GET `/api/dashboard` | Persisted totals, top ranked founders, profile summary, and recent activity |
| GET `/api/profile` | Confirmed profile or null |
| PATCH `/api/profile` | `displayName`, `expectedVersion`, `facts`, and `preferences`. Use version zero for a first save |
| POST `/api/profile/extract` | `text` and optional `consent`. Returns draft facts and extraction provider |
| GET `/api/founders` | `q`, `sector`, `location`, `role`, `sort`, `page` or `cursor`, `limit`. Returns scores, filter options, and the next cursor |
| GET `/api/founders/:id` | Profile, structured facts and sources, match breakdown, supplied research queue, publication context, freshness, mailbox evidence, and DNS history |
| GET `/api/saved` | Same list query, limited to the current candidate’s shortlist |
| GET `/api/startups/:id` | Sourced company details and founders |
| POST, PUT, DELETE `/api/saved/:id` | Save or remove a founder |
| GET `/api/reference` | Role, skill, industry, location, and work preference options |
| GET `/api/directory-quality` | Authenticated aggregate contact, source, integrity, and research cost report with a v3 dataset breakdown |
| GET `/api/settings` | Verified account address, enabled integration modes, and test eligibility |
| PATCH `/api/settings` | Save `experienceLevel` and `workMode`. Use `null` to clear a selection |

Fact kinds are `education`, `employment`, `skill`, `project`, and `certification`. Each fact has a title and may include its existing UUID, organisation, dates, description, contribution, or HTTP link. Preferences accept arrays for interests, roles, sectors, locations, and work modes, plus a career objective. Dates use a four-digit year with an optional numeric month. Profile extraction returns proposed `facts` and separate `profile` suggestions for candidate review.

Founder details include `facts`, `researchQueue`, `contactReviews`, and classified `contact` entries. A contact's `history` contains up to 12 address-specific checks. `suppliedDnsHistory` contains imported domain observations. Publication dates preserve the precision of the source. Routing, mailbox, and contact freshness are separate fields.

## Draft and outreach endpoints

| Method and path | Input and result |
| --- | --- |
| GET `/api/outreach` | `status` and `page`. Returns drafts and recent owned events |
| GET `/api/outreach/events` | `event` accepts `all`, `drafts`, `tests`, or `notes`. Returns a paginated, owned history |
| GET `/api/drafts` | Same list and filters as `/api/outreach` |
| POST `/api/outreach/notes` | `founderId`, optional `draftId`, `type`, and `notes` |
| POST `/api/drafts` | `founderId`, optional `goal`, `tone`, and `consent` |
| GET `/api/drafts/:id` | Current draft, full revision history, source snapshots, and test attempts |
| PATCH `/api/drafts/:id` | `expectedRevision`, `subject`, `body`. Creates a manual revision |
| POST `/api/drafts/:id/refine` | `expectedRevision` and generation options. Creates a revision with updated evidence |
| POST `/api/drafts/:id/approve` | `expectedRevision`. Approves the current saved content |
| POST `/api/drafts/:id/test` | `expectedRevision`, UUID `idempotencyKey`. Starts or retrieves the reserved self-test |
| POST `/api/drafts/:id/archive`, `/restore` | Archives or restores the draft without deleting its history |
| POST `/api/attempts/:id/status` | Checks an owned Resend message ID, persists a provider event or status change, and returns the updated attempt |
| POST `/api/attempts/:id/receipt` | Records candidate confirmation after local capture, provider acceptance, or confirmed delivery |

Notes accept `NOTE`, `REPLY_REPORTED`, or `INTERVIEW_REPORTED`. Goals accept `internship`, `early-career`, `project`, or `conversation`. Tones accept `warm`, `direct`, or `formal`. The server chooses the approved recipient and envelope. An existing test reservation is reused for the same draft revision, even if the caller changes the idempotency key.

`EMAIL_CONFIGURATION` means the selected provider is unavailable or incomplete. A successful test request returns a recorded attempt whose `status` describes the actual outcome. A failed Resend status lookup leaves the last known result in place. Requests to check a given attempt must be at least 15 seconds apart.
