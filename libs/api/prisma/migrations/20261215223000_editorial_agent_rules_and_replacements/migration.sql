-- AlterTable
ALTER TABLE "ai.editorial_agent_findings" ADD COLUMN "replacement" TEXT;

-- CreateTable
CREATE TABLE "ai.editorial_agent_rules" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "agentId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sourceSubAgentName" TEXT,
    "sourceQuote" TEXT,
    "sourceMessage" TEXT,
    "createdByUserId" TEXT,
    "createdByApiTokenId" TEXT,
    "modifiedByUserId" TEXT,
    "modifiedByApiTokenId" TEXT,

    CONSTRAINT "ai.editorial_agent_rules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai.editorial_agent_rules_agentId_createdAt_idx" ON "ai.editorial_agent_rules"("agentId", "createdAt");

-- AddForeignKey
ALTER TABLE "ai.editorial_agent_rules" ADD CONSTRAINT "ai.editorial_agent_rules_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "ai.editorial_agents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai.editorial_agent_rules" ADD CONSTRAINT "ai.editorial_agent_rules_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai.editorial_agent_rules" ADD CONSTRAINT "ai.editorial_agent_rules_createdByApiTokenId_fkey" FOREIGN KEY ("createdByApiTokenId") REFERENCES "api-tokens.tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai.editorial_agent_rules" ADD CONSTRAINT "ai.editorial_agent_rules_modifiedByUserId_fkey" FOREIGN KEY ("modifiedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai.editorial_agent_rules" ADD CONSTRAINT "ai.editorial_agent_rules_modifiedByApiTokenId_fkey" FOREIGN KEY ("modifiedByApiTokenId") REFERENCES "api-tokens.tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;
