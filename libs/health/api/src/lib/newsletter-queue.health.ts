import { Inject, Injectable, Optional } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';

/**
 * Provided by the newsletter module when the SMTP channel has a queue
 * (`NewsletterModule.register()`); absent otherwise.
 */
export const NEWSLETTER_QUEUE_STATUS = 'NEWSLETTER_QUEUE_STATUS';

export interface NewsletterQueueStatusSource {
  status(): Promise<'reachable' | 'not-configured' | 'unreachable'>;
}

/**
 * The newsletter queue's Redis, for `/health` only. Without a queue (review
 * environments, media still on Mailchimp, D11) it is up: nothing is missing.
 */
@Injectable()
export class NewsletterQueueHealthIndicator {
  constructor(
    private health: HealthIndicatorService,
    @Optional()
    @Inject(NEWSLETTER_QUEUE_STATUS)
    private queue?: NewsletterQueueStatusSource
  ) {}

  async isHealthy<Key extends string>(key: Key) {
    const indicator = this.health.check(key);
    const status = this.queue ? await this.queue.status() : 'not-configured';

    switch (status) {
      case 'reachable':
        return indicator.up();
      case 'not-configured':
        return indicator.up({ message: 'not configured' });
      default:
        return indicator.down('The newsletter queue Redis is unreachable');
    }
  }
}
