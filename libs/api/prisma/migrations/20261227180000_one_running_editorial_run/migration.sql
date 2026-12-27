-- Two requests at the same moment could both start a review or a pass over the
-- archive and pay for it twice. Prisma does not know partial indexes, so these
-- two are only here.

-- Runs that were started twice before: the newest one goes on.
UPDATE "ai.editorial_agent_runs" AS "run"
SET "status" = 'failed', "finishedAt" = now(), "modifiedAt" = now()
WHERE "run"."status" = 'running'
  AND EXISTS (
    SELECT 1
    FROM "ai.editorial_agent_runs" AS "newer"
    WHERE "newer"."articleId" = "run"."articleId"
      AND "newer"."status" = 'running'
      AND ("newer"."createdAt", "newer"."id") > ("run"."createdAt", "run"."id")
  );

UPDATE "ai.editorial_sub_agent_runs" AS "part"
SET "status" = 'failed', "finishedAt" = now(), "modifiedAt" = now()
FROM "ai.editorial_agent_runs" AS "run"
WHERE "run"."id" = "part"."runId"
  AND "run"."status" = 'failed'
  AND "part"."status" = 'running';

UPDATE "ai.editorial_house_rule_runs" AS "run"
SET "status" = 'failed', "finishedAt" = now(), "modifiedAt" = now()
WHERE "run"."status" = 'running'
  AND EXISTS (
    SELECT 1
    FROM "ai.editorial_house_rule_runs" AS "newer"
    WHERE "newer"."agentId" = "run"."agentId"
      AND "newer"."status" = 'running'
      AND ("newer"."createdAt", "newer"."id") > ("run"."createdAt", "run"."id")
  );

-- CreateIndex
CREATE UNIQUE INDEX "ai.editorial_agent_runs_running_key"
ON "ai.editorial_agent_runs"("articleId")
WHERE "status" = 'running';

-- CreateIndex
CREATE UNIQUE INDEX "ai.editorial_house_rule_runs_running_key"
ON "ai.editorial_house_rule_runs"("agentId")
WHERE "status" = 'running';
