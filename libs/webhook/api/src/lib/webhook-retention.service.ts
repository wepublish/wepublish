import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { WebhookDeliveries } from '@nestjs/webhooks';
import { DistributedClaims } from '@wepublish/dragonfly/api';
import { logger } from '@wepublish/utils/api';

export const DEFAULT_RETENTION_DAYS = 30;

const NIGHT_CLAIM_MS = 12 * 60 * 60 * 1000;
const CLAIM_RETRY_FOR_MS = 60_000;

/**
 * Empties the delivery log every night: finished deliveries older than the
 * retention, their attempts, and the messages nothing refers to any more
 * (the ones with a user's name and email among them).
 */
@Injectable()
export class WebhookRetentionService {
  constructor(
    private deliveries: WebhookDeliveries,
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

    const deleted = await this.deliveries.prune(`${this.retentionDays}d`);

    if (deleted) {
      logger('webhook').info(
        `Pruned ${deleted} webhook deliveries older than ${this.retentionDays} days`
      );
    }

    return deleted;
  }
}
