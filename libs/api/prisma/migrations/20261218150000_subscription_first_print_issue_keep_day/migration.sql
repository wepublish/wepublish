-- «Abo-Start»: 20261203090000 turned every day without an issue on or after
-- it into «after the newest issue». That is the same start only for the day
-- right after that issue's ship day (a reader chose the upcoming issue). A
-- day set further ahead would start earlier than it says. Those rows go back
-- to their day, which was never cleared: it holds the reader back until an
-- issue ships on or after it, and the subscription then names that issue.
--
-- The earlier migration stays as it was applied. On a database without such
-- rows this changes nothing.
UPDATE "subscriptions" s
SET "firstPrintIssueId" = NULL,
    "firstPrintIssueAfter" = false
FROM "print.issues" i
WHERE i."id" = s."firstPrintIssueId"
  AND s."firstPrintIssueFrom" IS NOT NULL
  AND s."firstPrintIssueFrom" >
      i."issueDate" + CASE WHEN s."firstPrintIssueAfter" THEN 1 ELSE 0 END;
