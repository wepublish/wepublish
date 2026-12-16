-- CreateTable
CREATE TABLE "newsletter_campaign_stats" (
    "campaignId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "engagement" JSONB NOT NULL,
    "perLink" JSONB NOT NULL,
    "perDomain" JSONB NOT NULL,
    "hourly" JSONB NOT NULL,

    CONSTRAINT "newsletter_campaign_stats_pkey" PRIMARY KEY ("campaignId")
);

-- AddForeignKey
ALTER TABLE "newsletter_campaign_stats" ADD CONSTRAINT "newsletter_campaign_stats_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "newsletter_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
