-- «Abo-Start» names the issue itself instead of a day, so correcting an
-- issue's ship day no longer changes which issue a subscription starts with.
ALTER TABLE "subscriptions"
  ADD COLUMN "firstPrintIssueId" TEXT,
  ADD COLUMN "firstPrintIssueAfter" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "subscriptions"
  ADD CONSTRAINT "subscriptions_firstPrintIssueId_fkey"
  FOREIGN KEY ("firstPrintIssueId") REFERENCES "print.issues"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "subscriptions_firstPrintIssueId_idx" ON "subscriptions"("firstPrintIssueId");

-- the stored day stood for the first issue shipped on or after it
UPDATE "subscriptions" s
SET "firstPrintIssueId" = (
  SELECT i."id" FROM "print.issues" i
  WHERE i."issueDate" >= s."firstPrintIssueFrom"
  ORDER BY i."issueDate" ASC, i."number" ASC
  LIMIT 1
)
WHERE s."firstPrintIssueFrom" IS NOT NULL;

-- no such issue yet: the one after the last issue shipped before that day
UPDATE "subscriptions" s
SET "firstPrintIssueId" = (
      SELECT i."id" FROM "print.issues" i
      WHERE i."issueDate" < s."firstPrintIssueFrom"
      ORDER BY i."issueDate" DESC, i."number" DESC
      LIMIT 1
    ),
    "firstPrintIssueAfter" = true
WHERE s."firstPrintIssueFrom" IS NOT NULL
  AND s."firstPrintIssueId" IS NULL
  AND EXISTS (
    SELECT 1 FROM "print.issues" i WHERE i."issueDate" < s."firstPrintIssueFrom"
  );
