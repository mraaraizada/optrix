CREATE TYPE "AccountTokenKind" AS ENUM ('VERIFY', 'RESET');
CREATE TYPE "MailStatus" AS ENUM ('PENDING', 'CAPTURED', 'ACCEPTED', 'FAILED', 'UNKNOWN');
CREATE TYPE "ContactOrigin" AS ENUM ('PUBLISHED_FOUNDER', 'PUBLISHED_ROLE', 'INFERRED', 'UNAVAILABLE');

CREATE TABLE "User" (
  "id" UUID PRIMARY KEY,
  "email" TEXT NOT NULL UNIQUE,
  "passwordHash" TEXT NOT NULL,
  "verifiedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ("email" = lower("email"))
);

CREATE TABLE "Session" (
  "id" UUID PRIMARY KEY,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "revokedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "RefreshToken" (
  "hash" CHAR(64) PRIMARY KEY,
  "sessionId" UUID NOT NULL REFERENCES "Session"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "consumedAt" TIMESTAMPTZ
);

CREATE TABLE "AccountToken" (
  "hash" CHAR(64) PRIMARY KEY,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "kind" "AccountTokenKind" NOT NULL,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "consumedAt" TIMESTAMPTZ
);

CREATE TABLE "Profile" (
  "id" UUID PRIMARY KEY,
  "userId" UUID NOT NULL UNIQUE REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "displayName" TEXT NOT NULL,
  "facts" JSONB NOT NULL,
  "preferences" JSONB NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" >= 1),
  "confirmedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Company" (
  "id" UUID PRIMARY KEY,
  "domain" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "sector" TEXT NOT NULL,
  "location" TEXT NOT NULL,
  "indiaBasis" TEXT NOT NULL,
  "inclusionReason" TEXT NOT NULL,
  "skills" TEXT[],
  "roleTags" TEXT[],
  "domains" TEXT[],
  CHECK ("domain" = lower("domain"))
);

CREATE TABLE "Founder" (
  "id" UUID PRIMARY KEY,
  "companyId" UUID NOT NULL REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "background" TEXT NOT NULL,
  "sharedKeys" TEXT[],
  UNIQUE ("companyId", "name")
);

CREATE TABLE "Source" (
  "id" UUID PRIMARY KEY,
  "key" TEXT NOT NULL UNIQUE,
  "companyId" UUID NOT NULL REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "founderId" UUID REFERENCES "Founder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "url" TEXT NOT NULL,
  "factKey" TEXT NOT NULL,
  "factValue" TEXT NOT NULL,
  "checkedAt" TIMESTAMPTZ NOT NULL
);

CREATE TABLE "ContactResearch" (
  "id" UUID PRIMARY KEY,
  "key" TEXT NOT NULL UNIQUE,
  "founderId" UUID NOT NULL REFERENCES "Founder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "address" TEXT,
  "origin" "ContactOrigin" NOT NULL,
  "sourceId" UUID REFERENCES "Source"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "syntaxStatus" TEXT NOT NULL,
  "domainStatus" TEXT NOT NULL,
  "mailboxStatus" TEXT NOT NULL,
  "checkedAt" TIMESTAMPTZ NOT NULL,
  CHECK (("address" IS NULL) = ("origin" = 'UNAVAILABLE'))
);

CREATE TABLE "SavedFounder" (
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "founderId" UUID NOT NULL REFERENCES "Founder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("userId", "founderId")
);

CREATE TABLE "Draft" (
  "id" UUID PRIMARY KEY,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "founderId" UUID NOT NULL REFERENCES "Founder"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "currentRevision" INTEGER NOT NULL DEFAULT 1 CHECK ("currentRevision" >= 1),
  "approvedRevision" INTEGER,
  "approvedAt" TIMESTAMPTZ,
  "archivedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL,
  UNIQUE ("id", "userId"),
  CHECK ("approvedRevision" IS NULL OR "approvedRevision" = "currentRevision"),
  CHECK (("approvedRevision" IS NULL) = ("approvedAt" IS NULL))
);

CREATE TABLE "DraftRevision" (
  "draftId" UUID NOT NULL REFERENCES "Draft"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "revision" INTEGER NOT NULL CHECK ("revision" >= 1),
  "subject" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "evidence" JSONB NOT NULL,
  "factIds" TEXT[],
  "profileVersion" INTEGER NOT NULL CHECK ("profileVersion" >= 1),
  "provider" TEXT NOT NULL,
  "model" TEXT,
  "goal" TEXT NOT NULL,
  "tone" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("draftId", "revision")
);

CREATE TABLE "SendAttempt" (
  "id" UUID PRIMARY KEY,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "draftId" UUID NOT NULL,
  "revision" INTEGER NOT NULL,
  "idempotencyKey" UUID NOT NULL UNIQUE,
  "actualRecipient" TEXT NOT NULL,
  "mode" TEXT NOT NULL CHECK ("mode" IN ('capture', 'smtp')),
  "status" "MailStatus" NOT NULL DEFAULT 'PENDING',
  "messageId" TEXT,
  "errorCode" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMPTZ,
  "receiptAt" TIMESTAMPTZ,
  UNIQUE ("draftId", "revision"),
  FOREIGN KEY ("draftId", "userId") REFERENCES "Draft"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY ("draftId", "revision") REFERENCES "DraftRevision"("draftId", "revision") ON DELETE CASCADE ON UPDATE CASCADE,
  CHECK (("status" = 'PENDING') = ("completedAt" IS NULL)),
  CHECK ("receiptAt" IS NULL OR "status" IN ('CAPTURED', 'ACCEPTED'))
);

CREATE TABLE "OutreachEvent" (
  "id" UUID PRIMARY KEY,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "founderId" UUID NOT NULL REFERENCES "Founder"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "draftId" UUID,
  "type" TEXT NOT NULL,
  "notes" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("draftId", "userId") REFERENCES "Draft"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "Session_userId_expiresAt_idx" ON "Session"("userId", "expiresAt");
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");
CREATE INDEX "RefreshToken_sessionId_idx" ON "RefreshToken"("sessionId");
CREATE INDEX "AccountToken_userId_kind_idx" ON "AccountToken"("userId", "kind");
CREATE INDEX "AccountToken_expiresAt_idx" ON "AccountToken"("expiresAt");
CREATE INDEX "Company_sector_location_idx" ON "Company"("sector", "location");
CREATE INDEX "Source_companyId_founderId_idx" ON "Source"("companyId", "founderId");
CREATE INDEX "Source_founderId_idx" ON "Source"("founderId");
CREATE INDEX "ContactResearch_founderId_idx" ON "ContactResearch"("founderId");
CREATE INDEX "ContactResearch_address_idx" ON "ContactResearch"("address");
CREATE INDEX "SavedFounder_userId_createdAt_idx" ON "SavedFounder"("userId", "createdAt");
CREATE INDEX "SavedFounder_founderId_idx" ON "SavedFounder"("founderId");
CREATE INDEX "Draft_userId_archivedAt_updatedAt_idx" ON "Draft"("userId", "archivedAt", "updatedAt");
CREATE INDEX "Draft_founderId_idx" ON "Draft"("founderId");
CREATE INDEX "SendAttempt_userId_createdAt_idx" ON "SendAttempt"("userId", "createdAt");
CREATE INDEX "OutreachEvent_userId_createdAt_idx" ON "OutreachEvent"("userId", "createdAt");
CREATE INDEX "OutreachEvent_draftId_userId_idx" ON "OutreachEvent"("draftId", "userId");
CREATE INDEX "OutreachEvent_founderId_idx" ON "OutreachEvent"("founderId");
