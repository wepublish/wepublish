-- CreateEnum
CREATE TYPE "NewsletterCampaignChannel" AS ENUM ('mailchimp', 'smtp');

-- CreateEnum
CREATE TYPE "NewsletterSendStatus" AS ENUM ('scheduled', 'preparing', 'sending', 'paused', 'sent', 'canceled', 'failed');

-- CreateEnum
CREATE TYPE "NewsletterDeliveryState" AS ENUM ('pending', 'sending', 'sent', 'failed', 'skipped', 'unknown');

-- CreateEnum
CREATE TYPE "NewsletterSkipReason" AS ENUM ('deadAddress', 'placeholderAddress', 'duplicateAddress', 'repeatedSoftBounce', 'unsubscribedMeanwhile', 'userInactive', 'notEligible', 'noAddress', 'canceled');

-- CreateEnum
CREATE TYPE "NewsletterSmtpTls" AS ENUM ('starttls', 'implicit');

-- CreateEnum
CREATE TYPE "NewsletterRampState" AS ENUM ('mailchimp', 'ramping', 'rollingBack', 'smtp');

-- AlterEnum
ALTER TYPE "NewsletterSubscriberSource" ADD VALUE 'import';

-- AlterTable
ALTER TABLE "newsletter_campaigns" ADD COLUMN     "channel" "NewsletterCampaignChannel" NOT NULL DEFAULT 'mailchimp',
ADD COLUMN     "compiledAt" TIMESTAMPTZ(3),
ADD COLUMN     "finishedAt" TIMESTAMPTZ(3),
ADD COLUMN     "fromAddress" TEXT,
ADD COLUMN     "fromName" TEXT,
ADD COLUMN     "html" TEXT,
ADD COLUMN     "listId" TEXT,
ADD COLUMN     "mergeScope" JSONB,
ADD COLUMN     "replyTo" TEXT,
ADD COLUMN     "scheduledAt" TIMESTAMPTZ(3),
ADD COLUMN     "scheduledById" TEXT,
ADD COLUMN     "sendError" TEXT,
ADD COLUMN     "sendGeneration" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sendStatus" "NewsletterSendStatus",
ADD COLUMN     "startedAt" TIMESTAMPTZ(3),
ADD COLUMN     "subject" TEXT,
ADD COLUMN     "text" TEXT,
ADD COLUMN     "totalCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "trackClicks" BOOLEAN,
ADD COLUMN     "trackOpens" BOOLEAN,
ADD COLUMN     "utmCampaign" TEXT,
ADD COLUMN     "webHtml" TEXT;

-- AlterTable
ALTER TABLE "newsletter_lists" ADD COLUMN     "lastImportAt" TIMESTAMPTZ(3),
ADD COLUMN     "mailchimpInterestCategory" TEXT,
ADD COLUMN     "mailchimpInterestCategoryId" TEXT,
ADD COLUMN     "mailchimpInterestId" TEXT,
ADD COLUMN     "mailchimpInterestName" TEXT,
ADD COLUMN     "mailchimpListId" TEXT,
ADD COLUMN     "mailchimpRampTag" TEXT,
ADD COLUMN     "rampRolledBackAt" TIMESTAMPTZ(3),
ADD COLUMN     "rampState" "NewsletterRampState" NOT NULL DEFAULT 'smtp';

-- AlterTable
ALTER TABLE "newsletter_subscribers" ADD COLUMN     "mailchimpInterestSeen" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "rampTaggedAt" TIMESTAMPTZ(3),
ADD COLUMN     "rampedAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "newsletter_deliveries" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "campaignId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "subscriberId" TEXT,
    "email" TEXT NOT NULL,
    "state" "NewsletterDeliveryState" NOT NULL DEFAULT 'pending',
    "skipReason" "NewsletterSkipReason",
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMPTZ(3),
    "providerMessageId" TEXT,
    "deliveredAt" TIMESTAMPTZ(3),
    "softBouncedAt" TIMESTAMPTZ(3),
    "bouncedAt" TIMESTAMPTZ(3),
    "blockedAt" TIMESTAMPTZ(3),
    "complainedAt" TIMESTAMPTZ(3),
    "unsubscribedAt" TIMESTAMPTZ(3),
    "softBounceDetail" TEXT,
    "bounceDetail" TEXT,
    "blockDetail" TEXT,
    "firstOpenAt" TIMESTAMPTZ(3),
    "firstHumanOpenAt" TIMESTAMPTZ(3),
    "firstClickAt" TIMESTAMPTZ(3),
    "openCount" INTEGER NOT NULL DEFAULT 0,
    "clickCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "newsletter_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "newsletter_links" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "campaignId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "url" TEXT NOT NULL,
    "label" TEXT,

    CONSTRAINT "newsletter_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings.newslettersender" (
    "id" TEXT NOT NULL DEFAULT uuidv7(),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "name" TEXT,
    "smtpHost" TEXT NOT NULL,
    "smtpPort" INTEGER NOT NULL,
    "smtpTls" "NewsletterSmtpTls" NOT NULL,
    "smtpUser" TEXT,
    "smtpPassword" TEXT,
    "fromName" TEXT NOT NULL,
    "fromAddress" TEXT NOT NULL,
    "replyToAddress" TEXT,
    "organisationName" TEXT NOT NULL,
    "postalAddress" TEXT NOT NULL,
    "phone" TEXT,
    "trackingBaseUrl" TEXT,
    "relay" TEXT NOT NULL DEFAULT 'brevo',
    "webhookSecret" TEXT,
    "lastWebhookAt" TIMESTAMPTZ(3),

    CONSTRAINT "settings.newslettersender_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "newsletter_deliveries_campaignId_state_idx" ON "newsletter_deliveries"("campaignId", "state");

-- CreateIndex
CREATE INDEX "newsletter_deliveries_userId_createdAt_idx" ON "newsletter_deliveries"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "newsletter_deliveries_subscriberId_idx" ON "newsletter_deliveries"("subscriberId");

-- CreateIndex
CREATE INDEX "newsletter_deliveries_providerMessageId_idx" ON "newsletter_deliveries"("providerMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "newsletter_deliveries_campaignId_userId_key" ON "newsletter_deliveries"("campaignId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "newsletter_links_campaignId_position_key" ON "newsletter_links"("campaignId", "position");

-- CreateIndex
CREATE INDEX "newsletter_campaigns_sendStatus_scheduledAt_idx" ON "newsletter_campaigns"("sendStatus", "scheduledAt");

-- CreateIndex
CREATE INDEX "newsletter_campaigns_listId_idx" ON "newsletter_campaigns"("listId");

-- CreateIndex
CREATE UNIQUE INDEX "newsletter_lists_mailchimpInterestCategory_mailchimpInteres_key" ON "newsletter_lists"("mailchimpInterestCategory", "mailchimpInterestName");

-- AddForeignKey
ALTER TABLE "newsletter_campaigns" ADD CONSTRAINT "newsletter_campaigns_listId_fkey" FOREIGN KEY ("listId") REFERENCES "newsletter_lists"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "newsletter_deliveries" ADD CONSTRAINT "newsletter_deliveries_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "newsletter_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "newsletter_deliveries" ADD CONSTRAINT "newsletter_deliveries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "newsletter_deliveries" ADD CONSTRAINT "newsletter_deliveries_subscriberId_fkey" FOREIGN KEY ("subscriberId") REFERENCES "newsletter_subscribers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "newsletter_links" ADD CONSTRAINT "newsletter_links_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "newsletter_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One address gets at most one mail per campaign; skipped rows may share it.
-- Prisma cannot express a partial index, so schema.prisma does not declare it:
-- check that later generated migrations do not drop it.
CREATE UNIQUE INDEX "newsletter_deliveries_campaign_email_key"
  ON "newsletter_deliveries" ("campaignId", "email") WHERE "state" <> 'skipped';
