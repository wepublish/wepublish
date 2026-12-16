import { Injectable, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaClient } from '@prisma/client';
import { DistributedClaims } from '@wepublish/dragonfly/api';
import { logger } from '@wepublish/utils/api';
import { subDays, subMonths } from 'date-fns';
import { NewsletterStatsService } from './newsletter-stats.service';

const NIGHT_CLAIM_MS = 12 * 60 * 60 * 1000;
const CLAIM_RETRY_FOR_MS = 60_000;

/** P14: what a hit keeps of its request. */
const HIT_DETAILS_DAYS = 30;
/** P14: raw events, then the campaign is rolled up. */
const ROLL_UP_DAYS = 90;
/** P14: engagement per reader. */
const ENGAGEMENT_MONTHS = 12;

/**
 * The newsletter's retention (§6.9, P14), nightly. Every step is idempotent,
 * so a second replica running it (without Dragonfly) costs time, not data.
 * It reads through Prisma only: a scheduled provider must never become
 * request-scoped (gotchas-api).
 */
@Injectable()
export class NewsletterRetentionService {
  constructor(
    private prisma: PrismaClient,
    private stats: NewsletterStatsService,
    @Optional() private claims?: DistributedClaims
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_4AM, { name: 'newsletterRetention' })
  async runNightly() {
    const claimed = await this.claims?.claim(
      'newsletter-retention',
      NIGHT_CLAIM_MS,
      {
        retryForMs: CLAIM_RETRY_FOR_MS,
      }
    );

    if (claimed === 'taken') {
      return null;
    }

    return this.run();
  }

  async run(now = new Date()) {
    const hitDetailsCleared = await this.prisma.$executeRaw`
      UPDATE newsletter_events SET "ipPrefix" = NULL, "userAgent" = NULL
      WHERE "occurredAt" < ${subDays(now, HIT_DETAILS_DAYS)}
        AND ("ipPrefix" IS NOT NULL OR "userAgent" IS NOT NULL)`;

    const due = await this.prisma.newsletterCampaign.findMany({
      where: {
        startedAt: { lt: subDays(now, ROLL_UP_DAYS) },
        rolledUpAt: null,
      },
      select: { id: true },
      orderBy: { startedAt: 'asc' },
    });
    let rolledUp = 0;

    for (const { id } of due) {
      if (await this.stats.rollUp(id)) {
        rolledUp++;
      }
    }

    const { evidenceDeleted, engagementCleared } = await this.forgetEngagement(
      subMonths(now, ENGAGEMENT_MONTHS)
    );

    if (hitDetailsCleared || rolledUp || evidenceDeleted || engagementCleared) {
      logger('newsletter').info(
        `Newsletter retention: ${hitDetailsCleared} hits shortened, ${rolledUp} campaigns rolled up, ${engagementCleared} readers' engagement and ${evidenceDeleted} click proofs removed`
      );
    }

    return { hitDetailsCleared, rolledUp, evidenceDeleted, engagementCleared };
  }

  /**
   * Engagement per reader goes 12 months after its campaign started, and with
   * it the `clicked` evidence those clicks left, except the newest proof of
   * each user and address: the evaluator lets the newest proof outweigh an
   * older bounce, so deleting it could turn an address dead again. That one
   * stays without its `providerEventId`, so it no longer names the issue.
   * Only deliveries with a click can have left evidence, and their clicks are
   * cleared in the same transaction, so each night looks at new ones only.
   */
  private async forgetEngagement(cutoff: Date) {
    return this.prisma.$transaction(
      async tx => {
        const proofs = tx.$queryRaw<{ id: string; newest: boolean }[]>`
          WITH old AS (
            SELECT 'newsletter:' || d.id || ':clicked' AS pid
            FROM newsletter_deliveries d
            JOIN newsletter_campaigns c ON c.id = d."campaignId"
            WHERE c."startedAt" < ${cutoff} AND d."firstClickAt" IS NOT NULL
          ),
          ranked AS (
            SELECT q.id, q."providerEventId",
              row_number() OVER (
                PARTITION BY q."userId", q.email
                ORDER BY q."occurredAt" DESC, q.id DESC
              ) AS n
            FROM email_quality_events q
            WHERE q.type = 'clicked'
              AND (q."userId", q.email) IN (
                SELECT e."userId", e.email FROM email_quality_events e
                WHERE e."providerEventId" IN (SELECT pid FROM old)
              )
          )
          SELECT id, n = 1 AS newest FROM ranked
          WHERE "providerEventId" IN (SELECT pid FROM old)`;
        const found = await proofs;
        const deleted = found
          .filter(proof => !proof.newest)
          .map(proof => proof.id);
        const anonymised = found
          .filter(proof => proof.newest)
          .map(proof => proof.id);

        if (deleted.length) {
          await tx.emailQualityEvent.deleteMany({
            where: { id: { in: deleted } },
          });
        }

        if (anonymised.length) {
          await tx.emailQualityEvent.updateMany({
            where: { id: { in: anonymised } },
            data: { providerEventId: null },
          });
        }

        const engagementCleared = await tx.$executeRaw`
          UPDATE newsletter_deliveries d SET
            "firstOpenAt" = NULL,
            "firstHumanOpenAt" = NULL,
            "firstClickAt" = NULL,
            "openCount" = 0,
            "clickCount" = 0
          FROM newsletter_campaigns c
          WHERE c.id = d."campaignId"
            AND c."startedAt" < ${cutoff}
            AND (d."firstOpenAt" IS NOT NULL OR d."firstHumanOpenAt" IS NOT NULL
              OR d."firstClickAt" IS NOT NULL OR d."openCount" > 0 OR d."clickCount" > 0)`;

        return { evidenceDeleted: deleted.length, engagementCleared };
      },
      { timeout: 300_000 }
    );
  }
}
