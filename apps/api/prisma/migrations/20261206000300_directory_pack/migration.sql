ALTER TABLE "Company" ALTER COLUMN "domain" DROP NOT NULL, ALTER COLUMN "location" DROP NOT NULL,
  ADD COLUMN "externalId" TEXT, ADD COLUMN "websiteUrl" TEXT, ADD COLUMN "careersUrl" TEXT,
  ADD COLUMN "stage" TEXT, ADD COLUMN "reviewedAt" TIMESTAMPTZ,
  ADD COLUMN "hiringStatus" TEXT NOT NULL DEFAULT 'unknown', ADD COLUMN "technicalBasis" TEXT;
CREATE UNIQUE INDEX "Company_externalId_key" ON "Company" ("externalId");

ALTER TABLE "Founder" ALTER COLUMN "background" DROP NOT NULL,
  ADD COLUMN "externalId" TEXT, ADD COLUMN "profileUrl" TEXT, ADD COLUMN "reviewedAt" TIMESTAMPTZ,
  ADD COLUMN "roleConfirmed" BOOLEAN NOT NULL DEFAULT FALSE;
CREATE UNIQUE INDEX "Founder_externalId_key" ON "Founder" ("externalId");
CREATE UNIQUE INDEX "Founder_id_companyId_key" ON "Founder" ("id", "companyId");

ALTER TABLE "Source" ADD COLUMN "supportedFields" TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN "status" TEXT NOT NULL DEFAULT 'source_reported';

ALTER TABLE "ContactResearch" ALTER COLUMN "founderId" DROP NOT NULL, ALTER COLUMN "checkedAt" DROP NOT NULL,
  ADD COLUMN "companyId" UUID, ADD COLUMN "contactType" TEXT, ADD COLUMN "discoveryStatus" TEXT, ADD COLUMN "externalId" TEXT,
  ADD COLUMN "sendAllowed" BOOLEAN NOT NULL DEFAULT FALSE CHECK (NOT "sendAllowed");
UPDATE "ContactResearch" AS contact SET "companyId" = founder."companyId"
  FROM "Founder" AS founder WHERE contact."founderId" = founder.id;
ALTER TABLE "ContactResearch" ALTER COLUMN "companyId" SET NOT NULL,
  DROP CONSTRAINT "ContactResearch_founderId_fkey",
  ADD CONSTRAINT "ContactResearch_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ContactResearch_founderId_companyId_fkey" FOREIGN KEY ("founderId", "companyId") REFERENCES "Founder"(id, "companyId") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "ContactResearch_companyId_founderId_idx" ON "ContactResearch" ("companyId", "founderId");
CREATE UNIQUE INDEX "ContactResearch_externalId_key" ON "ContactResearch" ("externalId");

CREATE TABLE "DirectoryReference" ("key" TEXT PRIMARY KEY, "value" JSONB NOT NULL);
CREATE TABLE "Preference" (
  "userId" UUID PRIMARY KEY REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "settings" JSONB NOT NULL
);
CREATE TABLE "ContactReview" (
  "key" TEXT PRIMARY KEY, "founderExternalId" TEXT NOT NULL REFERENCES "Founder"("externalId") ON DELETE CASCADE ON UPDATE CASCADE, "url" TEXT NOT NULL,
  "outcome" TEXT NOT NULL, "checkedAt" TIMESTAMPTZ NOT NULL
);
CREATE INDEX "ContactReview_founderExternalId_idx" ON "ContactReview" ("founderExternalId");
