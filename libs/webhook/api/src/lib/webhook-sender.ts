import { Injectable, OnModuleDestroy } from '@nestjs/common';
import {
  Prisma,
  PrismaClient,
  WebhookDeliveryStatus,
  WebhookEndpointStatus,
} from '@prisma/client';
import { FeaturesService } from '@wepublish/features/api';
import { logger } from '@wepublish/utils/api';
import {
  parseWebhookEventData,
  WebhookEventData,
  WebhookEventType,
} from './event-catalogue';
import { WebhookEndpointAccess } from './webhook-endpoint-access';
import { WebhookHttpClient } from './webhook-http-client';
import { buildWebhookMessage } from './webhook-message';
import { WebhookNotifier } from './webhook-notifier';
import { WebhookSecrets } from './webhook-secrets';
import { signWebhook, webhookMessageId } from './webhook-signer';

/**
 * How long the list of active endpoints is remembered per process. An
 * endpoint created or paused on another replica is seen after at most this
 * long.
 */
export const SUBSCRIPTIONS_CACHE_MS = 10_000;

/** Requests to one endpoint that may be open at once, per replica. */
export const MAX_CONCURRENT_PER_ENDPOINT = 4;

/**
 * Messages that may wait for one endpoint, per replica. A night of renewals
 * fits; beyond it the endpoint is not keeping up and the message is logged
 * as failed instead of filling the memory.
 */
export const MAX_WAITING_PER_ENDPOINT = 5_000;

/** An endpoint without a success for this long is switched off. */
export const FAILING_ENDPOINT_DISABLED_AFTER_MS = 5 * 24 * 60 * 60 * 1000;

/** How long a stopping application waits for requests that are on their way. */
export const SHUTDOWN_WAIT_MS = 20_000;

export type WebhookDispatchOptions = {
  /**
   * Names the fact, e.g. `invoice.paid:<invoiceId>`. A second report with
   * the same key does nothing, so code that can run twice stays harmless.
   */
  dedupeKey?: string;
  /** The record the event is about, for the delivery log. */
  subject?: { type: string; id: string };
};

const subscriber = {
  id: true,
  eventTypes: true,
  createdById: true,
  apiTokenId: true,
  includePersonalData: true,
  url: true,
} satisfies Prisma.WebhookEndpointSelect;

type Subscriber = Prisma.WebhookEndpointGetPayload<{
  select: typeof subscriber;
}>;

const sendable = {
  include: {
    event: true,
    // The one place that reads the signing secrets.
    endpoint: { omit: { secret: false, previousSecret: false } },
  },
} satisfies Prisma.WebhookDeliveryDefaultArgs;

type SendableDelivery = Prisma.WebhookDeliveryGetPayload<typeof sendable>;
type SendableEndpoint = SendableDelivery['endpoint'];

type Lane = { open: number; waiting: Array<() => Promise<void>> };

/**
 * Sends webhooks: once, right after the business action, without making
 * that action wait. There is no retry and no queue that survives a restart;
 * what is sent and how it went is written to the delivery log, from where
 * staff can send a message again.
 *
 * Business code does not call this. It puts `@Webhook` on the method that
 * does the action (see `webhook.decorator.ts`).
 */
@Injectable()
export class WebhookSender implements OnModuleDestroy {
  private subscribers?: { endpoints: Subscriber[]; until: number };
  private lanes = new Map<string, Lane>();
  private inFlight = new Set<Promise<void>>();

  constructor(
    /** Also handed to the hooks of `@Webhook`, which read facts with it. */
    readonly prisma: PrismaClient,
    private http: WebhookHttpClient,
    private access: WebhookEndpointAccess,
    private notifier: WebhookNotifier,
    private secrets: WebhookSecrets,
    private features: FeaturesService
  ) {}

  /**
   * Records the event and starts sending it to every endpoint that
   * subscribes. Resolves when the sends are started, not when they are
   * answered. It never throws: the business action has happened, and a
   * webhook must not undo it.
   */
  async dispatch<Type extends WebhookEventType>(
    type: Type,
    data: WebhookEventData<Type>,
    { dedupeKey, subject }: WebhookDispatchOptions = {}
  ): Promise<void> {
    try {
      // The kill switch.
      if (!(await this.features.isEnabled('webhooks'))) {
        return;
      }

      const endpoints = (await this.activeEndpoints()).filter(
        ({ eventTypes }) => eventTypes.includes(type)
      );

      // Cheap while nobody listens: nothing is written.
      if (!endpoints.length) {
        return;
      }

      // `skipDuplicates` is `ON CONFLICT DO NOTHING`: a repeated dedupe key
      // returns no row and raises no error.
      const [event] = await this.prisma.webhookEvent.createManyAndReturn({
        data: [
          {
            type,
            payload: parseWebhookEventData(
              type,
              data
            ) as Prisma.InputJsonObject,
            subjectType: subject?.type,
            subjectId: subject?.id,
            dedupeKey,
          },
        ],
        skipDuplicates: true,
        select: { id: true },
      });

      if (!event) {
        return;
      }

      for (const endpoint of endpoints) {
        const verdict = await this.access.check(endpoint, type);

        // `=== false` narrows in the non-strict libs that compile this too.
        if (verdict.allowed === false) {
          await this.pause(endpoint, verdict.reason);
          continue;
        }

        const delivery = await this.prisma.webhookDelivery.create({
          data: { eventId: event.id, endpointId: endpoint.id },
          select: { id: true },
        });

        this.enqueue(endpoint.id, delivery.id);
      }
    } catch (error) {
      logger('webhook').error(
        { err: error, type, dedupeKey },
        'Could not send a webhook event'
      );
    }
  }

  /**
   * Sends a delivery from the log again, with the message id it had: a
   * receiver that de-duplicates sees a repeat. Resolves when the send is
   * started.
   */
  async resend(deliveryId: string): Promise<void> {
    const delivery = await this.prisma.webhookDelivery.update({
      where: { id: deliveryId },
      data: { status: WebhookDeliveryStatus.pending },
      select: { id: true, endpointId: true },
    });

    this.enqueue(delivery.endpointId, delivery.id);
  }

  /** Call after an endpoint was created or changed in this process. */
  forgetSubscriptions() {
    this.subscribers = undefined;
  }

  /** Resolves when nothing is being sent or waiting to be. */
  async idle(): Promise<void> {
    while (this.inFlight.size) {
      await Promise.all(this.inFlight);
    }
  }

  /** Lets what is on its way finish, so no request is cut off. */
  async onModuleDestroy() {
    let timer: NodeJS.Timeout | undefined;

    await Promise.race([
      this.idle(),
      new Promise<void>(resolve => {
        timer = setTimeout(resolve, SHUTDOWN_WAIT_MS);
        timer.unref();
      }),
    ]);
    clearTimeout(timer);
  }

  private async activeEndpoints(): Promise<Subscriber[]> {
    if (this.subscribers && this.subscribers.until > Date.now()) {
      return this.subscribers.endpoints;
    }

    const endpoints = await this.prisma.webhookEndpoint.findMany({
      where: { status: WebhookEndpointStatus.active },
      select: subscriber,
    });

    this.subscribers = {
      endpoints,
      until: Date.now() + SUBSCRIPTIONS_CACHE_MS,
    };

    return endpoints;
  }

  /** One lane per endpoint, so a slow receiver only slows itself down. */
  private enqueue(endpointId: string, deliveryId: string) {
    const lane = this.lanes.get(endpointId) ?? { open: 0, waiting: [] };
    this.lanes.set(endpointId, lane);

    const overflow = lane.waiting.length >= MAX_WAITING_PER_ENDPOINT;
    let done = () => undefined as void;
    const finished = new Promise<void>(resolve => {
      done = resolve;
    });

    this.inFlight.add(finished);
    void finished.then(() => this.inFlight.delete(finished));

    lane.waiting.push(async () => {
      try {
        await (overflow ?
          this.conclude(deliveryId, new Date(), 0, {
            status: null,
            body: null,
            error: 'Too many messages were waiting for this endpoint.',
          })
        : this.send(deliveryId));
      } catch (error) {
        // Left `pending`; the nightly retention marks it as failed.
        logger('webhook').error(
          { err: error, deliveryId },
          'Webhook delivery failed unexpectedly'
        );
      } finally {
        done();
      }
    });

    this.drain(endpointId, lane);
  }

  private drain(endpointId: string, lane: Lane) {
    while (lane.open < MAX_CONCURRENT_PER_ENDPOINT && lane.waiting.length) {
      const next = lane.waiting.shift() as () => Promise<void>;

      lane.open++;
      void next().finally(() => {
        lane.open--;

        if (!lane.open && !lane.waiting.length) {
          this.lanes.delete(endpointId);
        } else {
          this.drain(endpointId, lane);
        }
      });
    }
  }

  private async send(deliveryId: string): Promise<void> {
    const delivery = await this.prisma.webhookDelivery.findUnique({
      where: { id: deliveryId },
      ...sendable,
    });

    if (!delivery) {
      return;
    }

    const { endpoint, event } = delivery;
    const now = new Date();
    const started = Date.now();
    let outcome: Outcome;

    if (endpoint.status !== WebhookEndpointStatus.active) {
      outcome = {
        status: null,
        body: null,
        error: 'The endpoint was switched off before the message went out.',
      };
    } else {
      try {
        const body = JSON.stringify(
          await buildWebhookMessage(
            this.prisma,
            event,
            endpoint.includePersonalData
          )
        );
        const response = await this.http.post(
          endpoint.url,
          signWebhook({
            id: webhookMessageId(event.id),
            timestamp: now,
            body,
            secrets: this.signingSecrets(endpoint, now),
          }),
          body
        );

        outcome = { status: response.status, body: response.body, error: null };
      } catch (error) {
        outcome = {
          status: null,
          body: null,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }

    const delivered = await this.conclude(
      deliveryId,
      now,
      Date.now() - started,
      outcome
    );

    if (endpoint.status !== WebhookEndpointStatus.active) {
      return;
    }

    if (delivered) {
      await this.prisma.webhookEndpoint.update({
        where: { id: endpoint.id },
        data: { lastSuccessAt: now, failingSince: null },
      });

      return;
    }

    if (outcome.status === 410) {
      await this.disable(
        endpoint,
        'The receiver answered 410 Gone: it no longer wants these messages.'
      );

      return;
    }

    await this.prisma.webhookEndpoint.updateMany({
      where: { id: endpoint.id, failingSince: null },
      data: { failingSince: now },
    });

    const failingSince = endpoint.failingSince ?? now;

    if (
      now.getTime() - failingSince.getTime() >=
      FAILING_ENDPOINT_DISABLED_AFTER_MS
    ) {
      await this.disable(
        endpoint,
        'No message was accepted for five days. Check the receiver, then switch the endpoint on again.'
      );
    }
  }

  /** Writes the attempt and the result; returns whether it was accepted. */
  private async conclude(
    deliveryId: string,
    startedAt: Date,
    durationMs: number,
    outcome: Outcome
  ): Promise<boolean> {
    const delivered =
      outcome.status !== null && outcome.status >= 200 && outcome.status < 300;

    await this.prisma.webhookAttempt.create({
      data: {
        deliveryId,
        startedAt,
        durationMs,
        responseStatus: outcome.status,
        responseBody: outcome.body,
        error: outcome.error,
      },
    });
    await this.prisma.webhookDelivery.update({
      where: { id: deliveryId },
      data: {
        status:
          delivered ?
            WebhookDeliveryStatus.delivered
          : WebhookDeliveryStatus.failed,
      },
    });

    return delivered;
  }

  private signingSecrets(endpoint: SendableEndpoint, now: Date): string[] {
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

  /** Nothing is sent to it, and nothing is kept for it, until it is resumed. */
  private async pause(
    endpoint: Pick<Subscriber, 'id' | 'url' | 'createdById'>,
    reason: string
  ) {
    const paused = await this.prisma.webhookEndpoint.updateMany({
      where: { id: endpoint.id, status: WebhookEndpointStatus.active },
      data: { status: WebhookEndpointStatus.paused, statusReason: reason },
    });

    this.forgetSubscriptions();

    // Only the replica that changed the status reports it.
    if (paused.count) {
      await this.notifier.endpointPaused(endpoint, reason);
    }
  }

  private async disable(endpoint: SendableEndpoint, reason: string) {
    const disabled = await this.prisma.webhookEndpoint.updateMany({
      where: {
        id: endpoint.id,
        status: { not: WebhookEndpointStatus.disabled },
      },
      data: { status: WebhookEndpointStatus.disabled, statusReason: reason },
    });

    this.forgetSubscriptions();
    this.access.forget(endpoint.id);

    if (disabled.count) {
      await this.notifier.endpointDisabled(endpoint, reason);
    }
  }
}

type Outcome = {
  status: number | null;
  body: string | null;
  error: string | null;
};
