import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Prisma,
  PrismaClient,
  WebhookDeliveryStatus,
  WebhookEndpointStatus,
} from '@prisma/client';
import { DistributedCounters } from '@wepublish/dragonfly/api';
import { logger } from '@wepublish/utils/api';
import { WebhookMessage } from './event-catalogue';
import { nextAttemptDelayMs, parseRetryAfter } from './retry-schedule';
import { WebhookEndpointAccess } from './webhook-endpoint-access';
import { WebhookHttpClient } from './webhook-http-client';
import { WebhookNotifier } from './webhook-notifier';
import { WebhookSecrets } from './webhook-secrets';
import { signWebhook, webhookMessageId } from './webhook-signer';

/** Events handed to endpoints, and deliveries sent, per round. */
const BATCH_SIZE = 100;

/** Requests to one endpoint that may be open at once, per replica. */
export const MAX_CONCURRENT_PER_ENDPOINT = 4;

export const DEFAULT_RATE_LIMIT_PER_SECOND = 10;

/**
 * A delivery that has been `sending` for this long was interrupted (process
 * restart, lost connection) and goes back into the queue. The request has a
 * 15 s timeout, so nothing healthy takes this long. If the request did go
 * out, the receiver gets the message twice with the same id.
 */
export const STALLED_AFTER_MS = 2 * 60 * 1000;

/** An endpoint without a success for this long is switched off. */
export const FAILING_ENDPOINT_DISABLED_AFTER_MS = 5 * 24 * 60 * 60 * 1000;

/** Answers on which a receiver's `Retry-After` is honoured. */
const RETRY_AFTER_STATUSES = [429, 502, 503, 504];

export const WEBHOOK_RANDOM = Symbol('WEBHOOK_RANDOM');

const dueDelivery = {
  include: {
    event: true,
    // The one place that reads the signing secrets.
    endpoint: { omit: { secret: false, previousSecret: false } },
  },
} satisfies Prisma.WebhookDeliveryDefaultArgs;

type DueDelivery = Prisma.WebhookDeliveryGetPayload<typeof dueDelivery>;
type DueEndpoint = DueDelivery['endpoint'];

type Outcome = {
  status: number | null;
  body: string | null;
  error: string | null;
  retryAfter: string | null;
};

/**
 * The work of one dispatcher round. Every step that more than one replica
 * could take at once is claimed with an `updateMany` whose `where` names the
 * state it expects, so the database decides who goes on: no lock is held
 * and none can be left behind.
 */
@Injectable()
export class WebhookDeliveryExecutor {
  private localRate = new Map<string, { second: number; count: number }>();

  constructor(
    private prisma: PrismaClient,
    private http: WebhookHttpClient,
    private access: WebhookEndpointAccess,
    private counters: DistributedCounters,
    private notifier: WebhookNotifier,
    private secrets: WebhookSecrets,
    private config: ConfigService,
    @Optional()
    @Inject(WEBHOOK_RANDOM)
    private random: () => number = Math.random
  ) {}

  /** Returns how much was done, so the caller knows whether to go on. */
  async runOnce(): Promise<number> {
    await this.recoverStalled();

    return (await this.fanOut()) + (await this.sendDue());
  }

  async recoverStalled(): Promise<void> {
    const now = new Date();

    await this.prisma.webhookDelivery.updateMany({
      where: {
        status: WebhookDeliveryStatus.sending,
        claimedAt: { lt: new Date(now.getTime() - STALLED_AFTER_MS) },
      },
      data: {
        status: WebhookDeliveryStatus.pending,
        nextAttemptAt: now,
        claimedAt: null,
      },
    });
  }

  /** Turns due events into one delivery per subscribed endpoint. */
  async fanOut(): Promise<number> {
    const now = new Date();
    const events = await this.prisma.webhookEvent.findMany({
      where: { fannedOutAt: null, availableAt: { lte: now } },
      orderBy: { createdAt: 'asc' },
      take: BATCH_SIZE,
      select: { id: true, type: true },
    });

    if (!events.length) {
      return 0;
    }

    const endpoints = await this.prisma.webhookEndpoint.findMany({
      where: {
        status: {
          in: [WebhookEndpointStatus.active, WebhookEndpointStatus.paused],
        },
      },
      select: { id: true, status: true, eventTypes: true },
    });

    let fannedOut = 0;

    for (const event of events) {
      // The claim and the deliveries commit together: an event is never
      // marked as handed out without its deliveries.
      fannedOut += await this.prisma.$transaction(async tx => {
        const claimed = await tx.webhookEvent.updateMany({
          where: { id: event.id, fannedOutAt: null },
          data: { fannedOutAt: now },
        });

        if (!claimed.count) {
          return 0;
        }

        const targets = endpoints.filter(({ eventTypes }) =>
          eventTypes.includes(event.type)
        );

        if (targets.length) {
          await tx.webhookDelivery.createMany({
            data: targets.map(endpoint => {
              const paused = endpoint.status === WebhookEndpointStatus.paused;

              return {
                eventId: event.id,
                endpointId: endpoint.id,
                status:
                  paused ?
                    WebhookDeliveryStatus.held
                  : WebhookDeliveryStatus.pending,
                nextAttemptAt: paused ? null : now,
              };
            }),
            skipDuplicates: true,
          });
        }

        return 1;
      });
    }

    return fannedOut;
  }

  /** Sends what is due; returns the number of requests made. */
  async sendDue(): Promise<number> {
    const due = await this.prisma.webhookDelivery.findMany({
      where: {
        status: WebhookDeliveryStatus.pending,
        nextAttemptAt: { lte: new Date() },
      },
      orderBy: { nextAttemptAt: 'asc' },
      take: BATCH_SIZE,
      ...dueDelivery,
    });

    const byEndpoint = new Map<string, DueDelivery[]>();

    for (const delivery of due) {
      byEndpoint.set(delivery.endpointId, [
        ...(byEndpoint.get(delivery.endpointId) ?? []),
        delivery,
      ]);
    }

    const sent = await Promise.all(
      [...byEndpoint.values()].map(deliveries =>
        this.sendToEndpoint(deliveries)
      )
    );

    return sent.reduce((sum, count) => sum + count, 0);
  }

  private async sendToEndpoint(deliveries: DueDelivery[]): Promise<number> {
    const queue = [...deliveries];
    let sent = 0;

    const worker = async () => {
      for (let delivery = queue.shift(); delivery; delivery = queue.shift()) {
        try {
          if (await this.attempt(delivery)) {
            sent++;
          }
        } catch (error) {
          // One delivery must not end the round for the others. If it was
          // left in `sending`, `recoverStalled` puts it back.
          logger('webhook').error(
            { err: error, deliveryId: delivery.id },
            'Webhook delivery attempt failed unexpectedly'
          );
        }
      }
    };

    await Promise.all(
      Array.from({ length: MAX_CONCURRENT_PER_ENDPOINT }, worker)
    );

    return sent;
  }

  /** Returns whether a request went out. */
  private async attempt(delivery: DueDelivery): Promise<boolean> {
    const { endpoint, event } = delivery;
    const now = new Date();

    if (endpoint.status !== WebhookEndpointStatus.active) {
      await this.prisma.webhookDelivery.updateMany({
        where: { id: delivery.id, status: WebhookDeliveryStatus.pending },
        data: {
          status:
            endpoint.status === WebhookEndpointStatus.paused ?
              WebhookDeliveryStatus.held
            : WebhookDeliveryStatus.cancelled,
          nextAttemptAt: null,
        },
      });

      return false;
    }

    const verdict = await this.access.check(endpoint, event.type);

    // `=== false` narrows in the non-strict libs that compile this file too.
    if (verdict.allowed === false) {
      await this.pause(endpoint, verdict.reason);

      return false;
    }

    const claimed = await this.prisma.webhookDelivery.updateMany({
      where: { id: delivery.id, status: WebhookDeliveryStatus.pending },
      data: {
        status: WebhookDeliveryStatus.sending,
        claimedAt: now,
        attemptCount: { increment: 1 },
      },
    });

    if (!claimed.count) {
      return false;
    }

    if (!(await this.withinRateLimit(endpoint.id, now))) {
      // Not an attempt: hand the delivery back for the next second.
      await this.prisma.webhookDelivery.updateMany({
        where: { id: delivery.id, status: WebhookDeliveryStatus.sending },
        data: {
          status: WebhookDeliveryStatus.pending,
          claimedAt: null,
          attemptCount: { increment: -1 },
          nextAttemptAt: new Date(
            (Math.floor(now.getTime() / 1000) + 1) * 1000
          ),
        },
      });

      return false;
    }

    const attemptCount = delivery.attemptCount + 1;
    const started = Date.now();
    const outcome = await this.send(delivery, now);

    await this.prisma.webhookAttempt.create({
      data: {
        deliveryId: delivery.id,
        startedAt: now,
        durationMs: Date.now() - started,
        responseStatus: outcome.status,
        responseBody: outcome.body,
        error: outcome.error,
      },
    });

    if (
      outcome.status !== null &&
      outcome.status >= 200 &&
      outcome.status < 300
    ) {
      await this.conclude(delivery.id, WebhookDeliveryStatus.delivered);
      await this.prisma.webhookEndpoint.update({
        where: { id: endpoint.id },
        data: { lastSuccessAt: now, failingSince: null },
      });

      return true;
    }

    if (outcome.status === 410) {
      await this.conclude(delivery.id, WebhookDeliveryStatus.failed);
      await this.disable(
        endpoint,
        'The receiver answered 410 Gone: it no longer wants these messages.'
      );

      return true;
    }

    await this.prisma.webhookEndpoint.updateMany({
      where: { id: endpoint.id, failingSince: null },
      data: { failingSince: now },
    });

    const delay = nextAttemptDelayMs(attemptCount, {
      random: this.random,
      retryAfterMs:
        RETRY_AFTER_STATUSES.includes(outcome.status ?? 0) ?
          parseRetryAfter(outcome.retryAfter, now)
        : undefined,
    });

    if (delay === null) {
      await this.conclude(delivery.id, WebhookDeliveryStatus.failed);
      await this.notifier.deliveryExhausted(endpoint, {
        deliveryId: delivery.id,
        eventId: event.id,
        eventType: event.type,
      });
    } else {
      await this.prisma.webhookDelivery.update({
        where: { id: delivery.id },
        data: {
          status: WebhookDeliveryStatus.pending,
          nextAttemptAt: new Date(now.getTime() + delay),
          claimedAt: null,
        },
      });
    }

    await this.disableIfFailingTooLong(endpoint, delivery.id, now);

    return true;
  }

  private async send(delivery: DueDelivery, now: Date): Promise<Outcome> {
    const { endpoint, event } = delivery;

    try {
      const body = JSON.stringify(await this.messageFor(delivery));
      const headers = signWebhook({
        id: webhookMessageId(event.id),
        timestamp: now,
        body,
        secrets: this.signingSecrets(endpoint, now),
      });
      const response = await this.http.post(endpoint.url, headers, body);

      return {
        status: response.status,
        body: response.body,
        error: null,
        retryAfter: response.retryAfter,
      };
    } catch (error) {
      return {
        status: null,
        body: null,
        error: error instanceof Error ? error.message : String(error),
        retryAfter: null,
      };
    }
  }

  /**
   * The message as this endpoint gets it. Personal data is looked up now and
   * never stored with the event, so a retry carries the user's current name
   * and email: the body can differ between attempts, the id does not.
   */
  private async messageFor({
    endpoint,
    event,
  }: DueDelivery): Promise<WebhookMessage> {
    const data = { ...(event.payload as Record<string, unknown>) };

    if (endpoint.includePersonalData && typeof data['userId'] === 'string') {
      data['user'] = await this.prisma.user.findUnique({
        where: { id: data['userId'] },
        select: { firstName: true, name: true, email: true },
      });
    }

    return {
      type: event.type,
      timestamp: event.createdAt.toISOString(),
      data,
    };
  }

  private signingSecrets(endpoint: DueEndpoint, now: Date): string[] {
    const rotating =
      endpoint.previousSecret &&
      endpoint.previousSecretExpiresAt &&
      endpoint.previousSecretExpiresAt > now;

    return [
      this.secrets.decrypt(endpoint.secret),
      ...(rotating ?
        [this.secrets.decrypt(endpoint.previousSecret as string)]
      : []),
    ];
  }

  private conclude(deliveryId: string, status: WebhookDeliveryStatus) {
    return this.prisma.webhookDelivery.update({
      where: { id: deliveryId },
      data: { status, nextAttemptAt: null, claimedAt: null },
    });
  }

  /** Stops sending but keeps what is waiting, for a replay after a resume. */
  private async pause(endpoint: DueEndpoint, reason: string) {
    const paused = await this.prisma.webhookEndpoint.updateMany({
      where: { id: endpoint.id, status: WebhookEndpointStatus.active },
      data: { status: WebhookEndpointStatus.paused, statusReason: reason },
    });

    await this.prisma.webhookDelivery.updateMany({
      where: {
        endpointId: endpoint.id,
        status: WebhookDeliveryStatus.pending,
      },
      data: { status: WebhookDeliveryStatus.held, nextAttemptAt: null },
    });

    // Only the replica that changed the status reports it.
    if (paused.count) {
      await this.notifier.endpointPaused(endpoint, reason);
    }
  }

  private async disable(endpoint: DueEndpoint, reason: string) {
    const disabled = await this.prisma.webhookEndpoint.updateMany({
      where: {
        id: endpoint.id,
        status: { not: WebhookEndpointStatus.disabled },
      },
      data: { status: WebhookEndpointStatus.disabled, statusReason: reason },
    });

    await this.prisma.webhookDelivery.updateMany({
      where: {
        endpointId: endpoint.id,
        status: {
          in: [WebhookDeliveryStatus.pending, WebhookDeliveryStatus.held],
        },
      },
      data: { status: WebhookDeliveryStatus.cancelled, nextAttemptAt: null },
    });

    this.access.forget(endpoint.id);

    if (disabled.count) {
      await this.notifier.endpointDisabled(endpoint, reason);
    }
  }

  private async disableIfFailingTooLong(
    endpoint: DueEndpoint,
    deliveryId: string,
    now: Date
  ) {
    // Read again: another delivery may have succeeded in the meantime.
    const current = await this.prisma.webhookEndpoint.findUnique({
      where: { id: endpoint.id },
      select: { failingSince: true },
    });

    if (
      !current?.failingSince ||
      now.getTime() - current.failingSince.getTime() <
        FAILING_ENDPOINT_DISABLED_AFTER_MS
    ) {
      return;
    }

    await this.conclude(deliveryId, WebhookDeliveryStatus.failed);
    await this.disable(
      endpoint,
      'No message was delivered for 5 days, so the endpoint was switched off.'
    );
  }

  get rateLimitPerSecond() {
    const configured = Number(this.config.get('WEBHOOK_RATE_LIMIT_PER_SECOND'));

    return Number.isFinite(configured) && configured > 0 ?
        configured
      : DEFAULT_RATE_LIMIT_PER_SECOND;
  }

  /**
   * A fixed window of one second per endpoint. The second is part of the
   * counter's name because `DistributedCounters.increment` renews the expiry
   * on every call: one name would never start a new window under load.
   */
  private async withinRateLimit(endpointId: string, now: Date) {
    const second = Math.floor(now.getTime() / 1000);
    const counted = await this.counters.increment(
      `webhook-rate:${endpointId}:${second}`,
      2000
    );

    if (counted.status === 'counted') {
      return counted.count <= this.rateLimitPerSecond;
    }

    // Without Dragonfly each replica counts for itself.
    const local = this.localRate.get(endpointId);
    const count = local?.second === second ? local.count + 1 : 1;
    this.localRate.set(endpointId, { second, count });

    return count <= this.rateLimitPerSecond;
  }
}
