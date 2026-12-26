-- CreateEnum
CREATE TYPE "EditorialAgentRunStatus" AS ENUM ('running', 'completed', 'failed');

-- CreateEnum
CREATE TYPE "EditorialAgentFindingSeverity" AS ENUM ('info', 'warning', 'critical');

-- AlterEnum
ALTER TYPE "AIProviderType" ADD VALUE 'anthropic';
ALTER TYPE "AIProviderType" ADD VALUE 'openai';
ALTER TYPE "AIProviderType" ADD VALUE 'gemini';
ALTER TYPE "AIProviderType" ADD VALUE 'open-webui';

-- AlterTable
ALTER TABLE "settings.aiprovider" ADD COLUMN     "model" TEXT,
ADD COLUMN     "url" TEXT;

-- CreateTable
CREATE TABLE "ai.editorial_agents" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "providerId" TEXT,

    CONSTRAINT "ai.editorial_agents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai.editorial_sub_agents" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "agentId" TEXT NOT NULL,
    "key" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "prompt" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "usePreviousPublications" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ai.editorial_sub_agents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai.editorial_agent_runs" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "articleId" TEXT NOT NULL,
    "articleRevisionId" TEXT,
    "status" "EditorialAgentRunStatus" NOT NULL DEFAULT 'running',
    "finishedAt" TIMESTAMPTZ(3),
    "startedByUserId" TEXT,
    "startedByApiTokenId" TEXT,

    CONSTRAINT "ai.editorial_agent_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai.editorial_sub_agent_runs" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "runId" TEXT NOT NULL,
    "subAgentId" TEXT,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "status" "EditorialAgentRunStatus" NOT NULL DEFAULT 'running',
    "finishedAt" TIMESTAMPTZ(3),
    "summary" TEXT,
    "error" TEXT,
    "model" TEXT,

    CONSTRAINT "ai.editorial_sub_agent_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai.editorial_agent_findings" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "subAgentRunId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "severity" "EditorialAgentFindingSeverity" NOT NULL,
    "blockIndex" INTEGER,
    "quote" TEXT,
    "message" TEXT NOT NULL,
    "suggestion" TEXT,
    "resolvedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ai.editorial_agent_findings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai.editorial_agents_key_key" ON "ai.editorial_agents"("key");

-- CreateIndex
CREATE INDEX "ai.editorial_sub_agents_agentId_position_idx" ON "ai.editorial_sub_agents"("agentId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ai.editorial_sub_agents_agentId_key_key" ON "ai.editorial_sub_agents"("agentId", "key");

-- CreateIndex
CREATE INDEX "ai.editorial_agent_runs_articleId_createdAt_idx" ON "ai.editorial_agent_runs"("articleId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "ai.editorial_sub_agent_runs_runId_position_idx" ON "ai.editorial_sub_agent_runs"("runId", "position");

-- CreateIndex
CREATE INDEX "ai.editorial_agent_findings_subAgentRunId_position_idx" ON "ai.editorial_agent_findings"("subAgentRunId", "position");

-- AddForeignKey
ALTER TABLE "ai.editorial_agents" ADD CONSTRAINT "ai.editorial_agents_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "settings.aiprovider"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai.editorial_sub_agents" ADD CONSTRAINT "ai.editorial_sub_agents_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "ai.editorial_agents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai.editorial_agent_runs" ADD CONSTRAINT "ai.editorial_agent_runs_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai.editorial_agent_runs" ADD CONSTRAINT "ai.editorial_agent_runs_articleRevisionId_fkey" FOREIGN KEY ("articleRevisionId") REFERENCES "articles.revisions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai.editorial_agent_runs" ADD CONSTRAINT "ai.editorial_agent_runs_startedByUserId_fkey" FOREIGN KEY ("startedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai.editorial_agent_runs" ADD CONSTRAINT "ai.editorial_agent_runs_startedByApiTokenId_fkey" FOREIGN KEY ("startedByApiTokenId") REFERENCES "api-tokens.tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai.editorial_sub_agent_runs" ADD CONSTRAINT "ai.editorial_sub_agent_runs_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ai.editorial_agent_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai.editorial_sub_agent_runs" ADD CONSTRAINT "ai.editorial_sub_agent_runs_subAgentId_fkey" FOREIGN KEY ("subAgentId") REFERENCES "ai.editorial_sub_agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai.editorial_agent_findings" ADD CONSTRAINT "ai.editorial_agent_findings_subAgentRunId_fkey" FOREIGN KEY ("subAgentRunId") REFERENCES "ai.editorial_sub_agent_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
