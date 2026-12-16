-- CreateEnum
CREATE TYPE "NewsletterEventType" AS ENUM ('open', 'click', 'unsubscribe', 'delivered', 'softBounce', 'hardBounce', 'blocked', 'complaint');

-- CreateEnum
CREATE TYPE "NewsletterEventVerdict" AS ENUM ('likelyHuman', 'appleMpp', 'scanner');

-- AlterTable
ALTER TABLE "newsletter_campaigns" ADD COLUMN     "rolledUpAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "newsletter_events" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveryId" TEXT NOT NULL,
    "type" "NewsletterEventType" NOT NULL,
    "providerEventId" TEXT,
    "linkPosition" INTEGER,
    "verdict" "NewsletterEventVerdict",
    "reasons" TEXT[],
    "detail" TEXT,
    "ipPrefix" TEXT,
    "userAgent" TEXT,

    CONSTRAINT "newsletter_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "newsletter_events_providerEventId_key" ON "newsletter_events"("providerEventId");

-- CreateIndex
CREATE INDEX "newsletter_events_deliveryId_type_idx" ON "newsletter_events"("deliveryId", "type");

-- CreateIndex
CREATE INDEX "newsletter_events_occurredAt_idx" ON "newsletter_events"("occurredAt");

-- AddForeignKey
ALTER TABLE "newsletter_events" ADD CONSTRAINT "newsletter_events_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "newsletter_deliveries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
