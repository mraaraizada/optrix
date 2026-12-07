ALTER TABLE "Founder"
  ADD COLUMN "roleSourceReviewedAt" TIMESTAMPTZ,
  ADD COLUMN "backgroundEvidenceStatus" TEXT,
  ADD COLUMN "researchNote" TEXT;

ALTER TABLE "Source"
  ADD COLUMN "sourceType" TEXT,
  ADD COLUMN "evidenceSummary" TEXT,
  ADD COLUMN "publishedAt" TEXT;

ALTER TABLE "ContactResearch"
  ADD COLUMN "sourceContext" TEXT,
  ADD COLUMN "sourcePublishedAt" TEXT,
  ADD COLUMN "sourceReviewedAt" TIMESTAMPTZ,
  ADD COLUMN "contactFreshness" TEXT,
  ADD COLUMN "researchNotes" TEXT,
  ADD COLUMN "associationEvidence" TEXT,
  ADD COLUMN "dnsDetail" TEXT;

ALTER TABLE "ContactReview"
  ADD COLUMN "method" TEXT,
  ADD COLUMN "context" TEXT,
  ADD COLUMN "publishedAt" TEXT,
  ADD COLUMN "elapsedSeconds" INTEGER;

CREATE UNIQUE INDEX "Source_id_founderId_key" ON "Source"("id", "founderId");

CREATE TABLE "FounderFact" (
  "externalId" TEXT PRIMARY KEY,
  "founderId" UUID NOT NULL,
  "sourceId" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "normalizedValue" TEXT NOT NULL,
  "evidenceStatus" TEXT NOT NULL,
  "eligibleForReview" BOOLEAN NOT NULL,
  "notes" TEXT,
  "matchReviewedAt" TIMESTAMPTZ,
  "matchReviewUrl" TEXT,
  CONSTRAINT "FounderFact_founderId_fkey" FOREIGN KEY ("founderId") REFERENCES "Founder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "FounderFact_sourceId_founderId_fkey" FOREIGN KEY ("sourceId", "founderId") REFERENCES "Source"("id", "founderId") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "FounderFact_match_review_check" CHECK (
    ("matchReviewedAt" IS NULL AND "matchReviewUrl" IS NULL)
    OR ("matchReviewedAt" IS NOT NULL AND "matchReviewUrl" IS NOT NULL AND "eligibleForReview")
  )
);
CREATE INDEX "FounderFact_founderId_kind_idx" ON "FounderFact"("founderId", "kind");
CREATE INDEX "FounderFact_sourceId_founderId_idx" ON "FounderFact"("sourceId", "founderId");

CREATE TABLE "FounderResearchQueue" (
  "founderId" UUID PRIMARY KEY,
  "tasks" TEXT[],
  "contactState" TEXT NOT NULL,
  "exhaustive" BOOLEAN NOT NULL,
  "elapsedSeconds" INTEGER,
  CONSTRAINT "FounderResearchQueue_founderId_fkey" FOREIGN KEY ("founderId") REFERENCES "Founder"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "DatasetDnsObservation" (
  "domain" TEXT NOT NULL,
  "checkedAt" TIMESTAMPTZ NOT NULL,
  "status" TEXT NOT NULL,
  "detail" TEXT NOT NULL,
  "mailboxStatus" TEXT NOT NULL,
  CONSTRAINT "DatasetDnsObservation_pkey" PRIMARY KEY ("domain", "checkedAt")
);
