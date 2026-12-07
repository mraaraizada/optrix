ALTER TABLE "DraftRevision" ADD COLUMN "approvedAt" TIMESTAMPTZ;

UPDATE "DraftRevision" AS revision
SET "approvedAt" = draft."approvedAt"
FROM "Draft" AS draft
WHERE revision."draftId" = draft.id AND revision.revision = draft."approvedRevision";
