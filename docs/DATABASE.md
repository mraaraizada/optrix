# Database and ownership

The app uses PostgreSQL 17 and Prisma. The schema and migration SQL live under `apps/api/prisma/`. Apply the migration with `npm run db:migrate`. Import directory records with `npm run seed`.

| Records | Purpose |
| --- | --- |
| User, Session, RefreshToken, AccountToken, EmailVerification | Verified identity, bcrypt hash, session revocation and rotation, single-use link digests, and keyed verification-code challenges |
| Profile | Confirmed facts with stable candidate-owned IDs, preferences, confirmation time, and optimistic version |
| Company, Founder, Source, ContactResearch, ContactReview | Stable import IDs, Indian operating evidence, source-reported claims, and publication and routing observations |
| FounderFact, FounderResearchQueue, DatasetDnsObservation | Stable v3 professional facts with a founder-owned source, supplied research tasks, and deduplicated historical DNS observations |
| ContactVerification, ContactMailboxEvidence | Append-only DNS snapshots and separately sourced mailbox evidence for the exact address |
| DirectoryReference, Preference | Supplied global reference configuration and candidate-owned work preferences |
| SavedFounder | A user-to-founder bookmark with a unique pair |
| Draft, DraftRevision | Owned editor, immutable revision text and evidence, profile version, and approval time |
| SendAttempt, EmailDeliveryEvent, OutreachEvent | Exact-revision reservation, provider message ID, observed delivery changes, candidate receipt, and activity |

## Ownership and concurrency

The JWT identifies a session. The API checks the stored session and verified account before authorising private endpoints. Every owned read or mutation includes the verified user ID. The schema ties test attempts and draft-related events to the draft’s owner with composite foreign keys.

Profile saves lock the account row and compare the requested version. Draft changes lock the owned draft row. A test-send transaction locks the draft, verifies approval, adds one attempt per revision, and commits before transport. Editing increments the revision and clears approval. A restarted worker can mark an old unresolved attempt unknown without sending again.

Contact intake validates the company and founder association, serialises address deduplication per company, and stores the reviewed statement with its publication source. A verification snapshot includes the exact address, time, lookup observations, syntax, association, and advisory checks. The contact page only associates snapshots with the current address. Database constraints enforce the allowed verification and evidence states. DNS verification leaves mailbox evidence unchanged.

The v3 migration adds the fact and research tables and nullable publication metadata. The seed updates existing companies, founders, sources, and contacts using their established import keys. It stores imported DNS observations by domain and timestamp and keeps newer address-specific verifications. A transactional advisory lock serializes seed runs, and the fact foreign key requires the source to belong to the same founder. Only explicitly reviewed organization facts can add shared-background points. See the [v3 data inventory](DATA.md).

PostgreSQL indexes lookups for user activity, saved founders, draft lists, email addresses, and source relations. Directory search applies database filters before ranking the small curated set in memory and slicing the requested page. Keep API authorization in the application even when you restrict network access to PostgreSQL.

## Retention and deletion

Uploaded PDFs stay in the browser and extraction text is processed without storage. Confirmed facts and drafts persist until account deletion. Deleting an account cascades through its profile, sessions, links, saves, drafts, test attempts, and activity. The shared directory remains available. A local capture mailbox is separate data. Clear its test messages if they contain information you want to remove.
