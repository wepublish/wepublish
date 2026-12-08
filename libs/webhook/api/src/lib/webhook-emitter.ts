import { Injectable } from '@nestjs/common';
import { Prisma, PrismaClient, WebhookEndpointStatus } from '@prisma/client';
import { logger } from '@wepublish/utils/api';
import {
  parseWebhookEventData,
  WebhookEventData,
  WebhookEventType,
} from './event-catalogue';
import { WebhookDispatcher } from './webhook-dispatcher.service';

/**
 * How long the set of subscribed event types is remembered per process. A
 * new endpoint therefore starts receiving after at most this long.
 */
export const SUBSCRIPTIONS_CACHE_MS = 10_000;

export type WebhookEmitOptions = {
  /**
   * Names the fact, e.g. `invoice.paid:<invoiceId>`. A second emit with the
   * same key does nothing, so call sites that can run twice stay harmless.
   */
  dedupeKey?: string;
  /** Not delivered before this moment; defaults to now. */
  availableAt?: Date;
  /** The record the event is about, for the delivery log. */
  subject?: { type: string; id: string };
  /**
   * Writes the event as part of the caller's transaction. Then a failed
   * write fails the transaction; without it, `emit` never throws.
   */
  tx?: Prisma.TransactionClient;
};

/**
 * Records that something happened, for the webhook dispatcher to deliver.
 * Call it at the business action, after the write it reports. It is cheap
 * while nobody listens: without a subscribed endpoint nothing is written.
 */
@Injectable()
export class WebhookEmitter {
  private subscriptions?: { types: Set<string>; until: number };

  constructor(
    private prisma: PrismaClient,
    private dispatcher: WebhookDispatcher
  ) {}

  async emit<Type extends WebhookEventType>(
    type: Type,
    data: WebhookEventData<Type>,
    options: WebhookEmitOptions = {}
  ): Promise<void> {
    if (options.tx) {
      await this.record(type, data, options, options.tx);

      return;
    }

    try {
      const recorded = await this.record(type, data, options, this.prisma);

      if (recorded && (options.availableAt ?? new Date()) <= new Date()) {
        this.dispatcher.kick();
      }
    } catch (error) {
      // The business action has happened; a webhook must not undo it. What
      // is lost here is picked up by the reconciliation sweeps.
      logger('webhook').error(
        { err: error, type, dedupeKey: options.dedupeKey },
        'Could not record a webhook event'
      );
    }
  }

  /** Call after an endpoint was created or changed in this process. */
  forgetSubscriptions() {
    this.subscriptions = undefined;
  }

  private async record<Type extends WebhookEventType>(
    type: Type,
    data: WebhookEventData<Type>,
    { dedupeKey, availableAt, subject }: WebhookEmitOptions,
    client: Prisma.TransactionClient
  ): Promise<boolean> {
    if (!(await this.subscribedTypes()).has(type)) {
      return false;
    }

    // `createMany` with `skipDuplicates` is `ON CONFLICT DO NOTHING`: a
    // repeated dedupe key raises no error, which would abort a transaction.
    const { count } = await client.webhookEvent.createMany({
      data: [
        {
          type,
          payload: parseWebhookEventData(type, data) as Prisma.InputJsonObject,
          subjectType: subject?.type,
          subjectId: subject?.id,
          dedupeKey,
          availableAt: availableAt ?? new Date(),
        },
      ],
      skipDuplicates: true,
    });

    return count > 0;
  }

  private async subscribedTypes(): Promise<Set<string>> {
    if (this.subscriptions && this.subscriptions.until > Date.now()) {
      return this.subscriptions.types;
    }

    const endpoints = await this.prisma.webhookEndpoint.findMany({
      where: { status: { not: WebhookEndpointStatus.disabled } },
      select: { eventTypes: true },
    });
    const types = new Set(endpoints.flatMap(({ eventTypes }) => eventTypes));

    this.subscriptions = { types, until: Date.now() + SUBSCRIPTIONS_CACHE_MS };

    return types;
  }
}
