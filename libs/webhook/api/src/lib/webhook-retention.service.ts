import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaClient, WebhookDeliveryStatus } from '@prisma/client';
import { DistributedClaims } from '@wepublish/dragonfly/api';
import { logger } from '@wepublish/utils/api';

export const DEFAULT_RETENTION_DAYS = 30;
export const RETENTION_BATCH_SIZE = 1_000;
export const MAX_BATCHES_PER_RUN = 100;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const NIGHT_CLAIM_MS = 12 * 60 * 60 * 1000;
const CLAIM_RETRY_FOR_MS = 60_000;

/**
 * A delivery still `pending` after this long was cut off by a restart: a
 * request has 15 seconds, and even a full lane is through long before.
 */
export const INTERRUPTED_AFTER_MS = 60 * 60 * 1000;

/**
 * Keeps the delivery log tidy every night: deletes old events (their
 * deliveries and attempts go with them through `ON DELETE CASCADE`) and
 * closes deliveries that a restart left unsent.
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
    if (claimed === 'taken') {
      return 0;
    }

    await this.failInterrupted();

    return this.pruneExpiredEvents();
  }

  /**
   * Sending happens in memory, so a restart loses what was waiting. Nothing
   * sends it again; the log should say so instead of "pending" for ever.
   */
  async failInterrupted() {
    const interrupted = await this.prisma.webhookDelivery.findMany({
      where: {
        status: WebhookDeliveryStatus.pending,
        modifiedAt: { lt: new Date(Date.now() - INTERRUPTED_AFTER_MS) },
      },
      select: { id: true },
      take: RETENTION_BATCH_SIZE,
    });

    for (const { id } of interrupted) {
      // The `where` leaves a delivery alone that was sent in the meantime.
      const { count } = await this.prisma.webhookDelivery.updateMany({
        where: { id, status: WebhookDeliveryStatus.pending },
        data: { status: WebhookDeliveryStatus.failed },
      });

      if (count) {
        await this.prisma.webhookAttempt.create({
          data: {
            deliveryId: id,
            startedAt: new Date(),
            durationMs: 0,
            error: 'Not sent: a restart of the API interrupted it.',
          },
        });
      }
    }

    return interrupted.length;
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
