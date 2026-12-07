ALTER TABLE "ContactResearch"
  ADD COLUMN "discoveryMethod" TEXT,
  ADD COLUMN "discoveryEvidence" TEXT,
  ADD COLUMN "discoveredAt" TIMESTAMPTZ,
  ADD COLUMN "patternFormat" TEXT;

UPDATE "ContactResearch" AS contact
SET "discoveredAt" = source."checkedAt",
    "discoveryEvidence" = source."factValue",
    "discoveryMethod" = CASE WHEN source.url LIKE 'https://www.ycombinator.com/%' THEN 'startup_directory' ELSE 'official_contact' END
FROM "Source" AS source
WHERE contact."sourceId" = source.id AND contact.origin IN ('PUBLISHED_FOUNDER', 'PUBLISHED_ROLE');

CREATE TABLE "ContactVerification" (
  id UUID PRIMARY KEY,
  "contactId" UUID NOT NULL REFERENCES "ContactResearch"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  address TEXT NOT NULL,
  "domainStatus" TEXT NOT NULL CHECK ("domainStatus" IN ('valid', 'invalid', 'unknown')),
  checks JSONB NOT NULL,
  "checkedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ContactVerification_contactId_checkedAt_idx" ON "ContactVerification" ("contactId", "checkedAt");

CREATE TABLE "ContactMailboxEvidence" (
  id UUID PRIMARY KEY,
  "contactId" UUID NOT NULL REFERENCES "ContactResearch"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  address TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('independently_verified', 'rejected_with_evidence')),
  url TEXT NOT NULL,
  finding TEXT NOT NULL,
  "checkedAt" TIMESTAMPTZ NOT NULL
);
CREATE UNIQUE INDEX "ContactMailboxEvidence_contactId_address_url_checkedAt_key" ON "ContactMailboxEvidence" ("contactId", address, url, "checkedAt");
CREATE INDEX "ContactMailboxEvidence_contactId_checkedAt_idx" ON "ContactMailboxEvidence" ("contactId", "checkedAt");
