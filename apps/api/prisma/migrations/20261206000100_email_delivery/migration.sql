ALTER TYPE "MailStatus" ADD VALUE 'DELIVERED' AFTER 'ACCEPTED';

ALTER TABLE "User" ADD COLUMN "name" TEXT;

CREATE TABLE "EmailVerification" (
  "userId" UUID PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "nonce" UUID NOT NULL,
  "hash" CHAR(64) NOT NULL,
  "issuedAt" TIMESTAMPTZ NOT NULL,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "failures" INTEGER NOT NULL DEFAULT 0 CHECK ("failures" BETWEEN 0 AND 5),
  "windowStart" TIMESTAMPTZ NOT NULL,
  "issuedCount" INTEGER NOT NULL CHECK ("issuedCount" BETWEEN 1 AND 5)
);

ALTER TABLE "SendAttempt"
  DROP CONSTRAINT "SendAttempt_mode_check",
  DROP CONSTRAINT "SendAttempt_check1",
  ADD CONSTRAINT "SendAttempt_mode_check" CHECK ("mode" IN ('capture', 'smtp', 'resend')),
  ADD CONSTRAINT "SendAttempt_receipt_message_check" CHECK ("receiptAt" IS NULL OR "messageId" IS NOT NULL),
  ADD COLUMN "checkedAt" TIMESTAMPTZ,
  ADD COLUMN "deliveredAt" TIMESTAMPTZ,
  ADD COLUMN "providerEvent" TEXT;

CREATE TABLE "EmailDeliveryEvent" (
  "id" UUID PRIMARY KEY,
  "attemptId" UUID NOT NULL REFERENCES "SendAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "status" "MailStatus" NOT NULL,
  "providerEvent" TEXT,
  "errorCode" TEXT,
  "observedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "EmailDeliveryEvent_attemptId_observedAt_idx" ON "EmailDeliveryEvent" ("attemptId", "observedAt");
