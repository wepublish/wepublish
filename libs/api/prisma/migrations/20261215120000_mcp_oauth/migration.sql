-- CreateTable
CREATE TABLE "mcp.clients" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "name" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "secretHash" TEXT NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "createdById" TEXT,

    CONSTRAINT "mcp.clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mcp.oauth_artifacts" (
    "model" TEXT NOT NULL,
    "idHash" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "grantId" TEXT,
    "accountId" TEXT,
    "clientId" TEXT,
    "uid" TEXT,
    "stamp" TEXT,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "consumedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mcp.oauth_artifacts_pkey" PRIMARY KEY ("model","idHash")
);

-- CreateIndex
CREATE UNIQUE INDEX "mcp.clients_clientId_key" ON "mcp.clients"("clientId");

-- CreateIndex
CREATE INDEX "mcp.clients_createdAt_idx" ON "mcp.clients"("createdAt");

-- CreateIndex
CREATE INDEX "mcp.oauth_artifacts_grantId_idx" ON "mcp.oauth_artifacts"("grantId");

-- CreateIndex
CREATE INDEX "mcp.oauth_artifacts_accountId_idx" ON "mcp.oauth_artifacts"("accountId");

-- CreateIndex
CREATE INDEX "mcp.oauth_artifacts_clientId_idx" ON "mcp.oauth_artifacts"("clientId");

-- CreateIndex
CREATE INDEX "mcp.oauth_artifacts_uid_idx" ON "mcp.oauth_artifacts"("uid");

-- CreateIndex
CREATE INDEX "mcp.oauth_artifacts_expiresAt_idx" ON "mcp.oauth_artifacts"("expiresAt");

-- AddForeignKey
ALTER TABLE "mcp.clients" ADD CONSTRAINT "mcp.clients_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

