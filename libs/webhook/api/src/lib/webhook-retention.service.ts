import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaClient } from '@prisma/client';
import { DistributedClaims } from '@wepublish/dragonfly/api';
import { logger } from '@wepublish/utils/api';

export const DEFAULT_RETENTION_DAYS = 30;
export const RETENTION_BATCH_SIZE = 1_000;
export const MAX_BATCHES_PER_RUN = 100;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const NIGHT_CLAIM_MS = 12 * 60 * 60 * 1000;
const CLAIM_RETRY_FOR_MS = 60_000;

/**
 * Deletes old events every night. Their deliveries and attempts go with them
 * through the foreign keys' `ON DELETE CASCADE`.
 */
@Injectable()
export class WebhookRetentionService {
  constructor(
    private prisma: PrismaClient,
    private config: ConfigService,
    private claims: DistributedClaims
  ) {}

  get retentionDays() {
    const configured = Number(this.config.get('WEBHOOK_RETENTION_DAYS'));

    return Number.isFinite(configured) && configured > 0 ?
        configured
      : DEFAULT_RETENTION_DAYS;
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: 'webhookRetention' })
  async pruneNightly() {
    const claimed = await this.claims.claim(
      'webhook-retention',
      NIGHT_CLAIM_MS,
      { retryForMs: CLAIM_RETRY_FOR_MS }
    );

    // Without Dragonfly every replica prunes; deleting twice is harmless.
    return claimed === 'taken' ? 0 : this.pruneExpiredEvents();
  }

  async pruneExpiredEvents(batchSize = RETENTION_BATCH_SIZE) {
    const cutoff = new Date(Date.now() - this.retentionDays * MS_PER_DAY);
    let deleted = 0;

    for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch++) {
      const expired = await this.prisma.webhookEvent.findMany({
        where: { createdAt: { lt: cutoff } },
        select: { id: true },
        take: batchSize,
      });

      if (!expired.length) {
        break;
      }

      const { count } = await this.prisma.webhookEvent.deleteMany({
        where: { id: { in: expired.map(({ id }) => id) } },
      });

      deleted += count;

      if (expired.length < batchSize) {
        break;
      }
    }

    if (deleted) {
      logger('webhook').info(
        `Pruned ${deleted} webhook events older than ${cutoff.toISOString()}`
      );
    }

    return deleted;
  }
}
