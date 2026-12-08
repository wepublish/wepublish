-- CreateEnum
CREATE TYPE "WebhookEndpointStatus" AS ENUM ('active', 'paused', 'disabled');

-- CreateEnum
CREATE TYPE "WebhookDeliveryStatus" AS ENUM ('pending', 'sending', 'delivered', 'failed', 'held', 'cancelled');

-- CreateTable
CREATE TABLE "webhooks.endpoints" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "url" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "eventTypes" TEXT[],
    "includePersonalData" BOOLEAN NOT NULL DEFAULT false,
    "secret" TEXT NOT NULL,
    "previousSecret" TEXT,
    "previousSecretExpiresAt" TIMESTAMPTZ(3),
    "status" "WebhookEndpointStatus" NOT NULL DEFAULT 'active',
    "statusReason" TEXT,
    "createdById" TEXT,
    "apiTokenId" TEXT,
    "lastSuccessAt" TIMESTAMPTZ(3),
    "failingSince" TIMESTAMPTZ(3),

    CONSTRAINT "webhooks.endpoints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhooks.events" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "type" TEXT NOT NULL,
    "subjectType" TEXT,
    "subjectId" TEXT,
    "payload" JSONB NOT NULL,
    "dedupeKey" TEXT,
    "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fannedOutAt" TIMESTAMPTZ(3),

    CONSTRAINT "webhooks.events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhooks.deliveries" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "eventId" TEXT NOT NULL,
    "endpointId" TEXT NOT NULL,
    "status" "WebhookDeliveryStatus" NOT NULL DEFAULT 'pending',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ(3),
    "claimedAt" TIMESTAMPTZ(3),

    CONSTRAINT "webhooks.deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhooks.attempts" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "deliveryId" TEXT NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "responseStatus" INTEGER,
    "responseBody" TEXT,
    "error" TEXT,

    CONSTRAINT "webhooks.attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "webhooks.endpoints_status_idx" ON "webhooks.endpoints"("status");

-- CreateIndex
CREATE UNIQUE INDEX "webhooks.events_dedupeKey_key" ON "webhooks.events"("dedupeKey");

-- CreateIndex
CREATE INDEX "webhooks.events_fannedOutAt_availableAt_idx" ON "webhooks.events"("fannedOutAt", "availableAt");

-- CreateIndex
CREATE INDEX "webhooks.events_createdAt_idx" ON "webhooks.events"("createdAt");

-- CreateIndex
CREATE INDEX "webhooks.events_type_createdAt_idx" ON "webhooks.events"("type", "createdAt");

-- CreateIndex
CREATE INDEX "webhooks.deliveries_status_nextAttemptAt_idx" ON "webhooks.deliveries"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "webhooks.deliveries_endpointId_createdAt_idx" ON "webhooks.deliveries"("endpointId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "webhooks.deliveries_eventId_endpointId_key" ON "webhooks.deliveries"("eventId", "endpointId");

-- CreateIndex
CREATE INDEX "webhooks.attempts_deliveryId_startedAt_idx" ON "webhooks.attempts"("deliveryId", "startedAt");

-- AddForeignKey
ALTER TABLE "webhooks.endpoints" ADD CONSTRAINT "webhooks.endpoints_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhooks.endpoints" ADD CONSTRAINT "webhooks.endpoints_apiTokenId_fkey" FOREIGN KEY ("apiTokenId") REFERENCES "api-tokens.tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhooks.deliveries" ADD CONSTRAINT "webhooks.deliveries_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "webhooks.events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhooks.deliveries" ADD CONSTRAINT "webhooks.deliveries_endpointId_fkey" FOREIGN KEY ("endpointId") REFERENCES "webhooks.endpoints"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhooks.attempts" ADD CONSTRAINT "webhooks.attempts_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "webhooks.deliveries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
