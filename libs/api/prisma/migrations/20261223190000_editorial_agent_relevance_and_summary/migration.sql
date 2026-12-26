-- AlterTable
ALTER TABLE "ai.editorial_agent_runs" ADD COLUMN "summary" TEXT;

-- AlterTable
ALTER TABLE "ai.editorial_agent_findings" ADD COLUMN "relevance" INTEGER NOT NULL DEFAULT 50;

-- Findings from before the rating take the relevance of their severity.
UPDATE "ai.editorial_agent_findings"
SET "relevance" = CASE "severity"
  WHEN 'critical' THEN 90
  WHEN 'warning' THEN 60
  ELSE 30
END;
