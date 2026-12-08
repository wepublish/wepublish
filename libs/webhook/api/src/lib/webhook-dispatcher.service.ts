import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { FeaturesService } from '@wepublish/features/api';
import { logger } from '@wepublish/utils/api';
import { WebhookDeliveryExecutor } from './webhook-delivery-executor';

export const DISPATCH_INTERVAL_MS = 5_000;

/** Bounds one run, so a flood of events cannot keep a tick alive forever. */
export const MAX_ROUNDS_PER_RUN = 20;

/**
 * Drives the delivery executor: every five seconds on every replica, and at
 * once when an event was just recorded. One run at a time per process; what
 * several replicas do at once is settled by the executor's claims.
 *
 * It has a schedule and a lifecycle hook, so nothing it injects may be
 * request-scoped (see gotchas-api.md on `@PrimeDataLoader`).
 */
@Injectable()
export class WebhookDispatcher implements OnModuleDestroy {
  private running: Promise<void> | null = null;
  private again = false;
  private stopping = false;

  constructor(
    private executor: WebhookDeliveryExecutor,
    private features: FeaturesService
  ) {}

  @Interval('webhookDispatch', DISPATCH_INTERVAL_MS)
  tick(): Promise<void> {
    return this.run();
  }

  /** Fire and forget: the caller is a business action and must not wait. */
  kick(): void {
    void this.run();
  }

  /** Lets the round that is running finish, so no send is cut off. */
  async onModuleDestroy() {
    this.stopping = true;
    await this.running;
  }

  private run(): Promise<void> {
    if (this.stopping) {
      return Promise.resolve();
    }

    if (this.running) {
      this.again = true;

      return this.running;
    }

    this.running = this.drain().finally(() => {
      this.running = null;
    });

    return this.running;
  }

  private async drain() {
    try {
      do {
        this.again = false;

        // The kill switch. Events stay in the outbox while it is off.
        if (!(await this.features.isEnabled('webhooks'))) {
          return;
        }

        for (
          let round = 0;
          round < MAX_ROUNDS_PER_RUN && !this.stopping;
          round++
        ) {
          if (!(await this.executor.runOnce())) {
            break;
          }
        }
      } while (this.again && !this.stopping);
    } catch (error) {
      logger('webhook').error({ err: error }, 'Webhook dispatch failed');
    }
  }
}
