import { createHash } from 'crypto';
import { Injectable } from '@nestjs/common';
import {
  NewWebhookMessage,
  WebhookEndpoints,
  Webhooks,
} from '@nestjs/webhooks';
import { Prisma, PrismaClient } from '@prisma/client';
import { FeaturesService } from '@wepublish/features/api';
import { logger } from '@wepublish/utils/api';
import {
  parseWebhookEventData,
  WebhookEventData,
  WebhookEventType,
} from './event-catalogue';
import { PERSONAL_DATA_TENANT } from './webhook-config';

/**
 * How long the list of endpoints is remembered per process. An endpoint
 * created on another replica gets its first message after at most this long.
 */
export const SUBSCRIPTIONS_CACHE_MS = 10_000;

/** More endpoints than an instance may have. */
const ALL_ENDPOINTS = 1_000;

export type WebhookDispatchOptions = {
  /**
   * Names the fact, e.g. `invoice.paid:<invoiceId>`. A second report with
   * the same key sends nothing, so code that can run twice stays harmless.
   */
  dedupeKey?: string;
};

type Listener = Pick<
  Awaited<ReturnType<WebhookEndpoints['list']>>[number],
  'tenant' | 'eventTypes' | 'enabled'
>;

/** The package takes letters, digits, `_` and `-`: our keys have `.` and `:`. */
const messageId = (key: string) =>
  `msg_${createHash('sha256').update(key).digest('hex')}`;

const isDuplicate = (error: unknown) =>
  /23505|messages_id_key|Unique constraint/i.test(
    error instanceof Error ? error.message : String(error)
  );

/**
 * Hands webhooks to `@nestjs/webhooks`, which signs, sends and logs them.
 * The message is written to the package's outbox in a short transaction and
 * a worker delivers it, so the business action never waits for a receiver
 * and a restart loses nothing.
 *
 * Business code does not call this. It puts `@Webhook` on the method that
 * does the action (see `webhook.decorator.ts`).
 */
@Injectable()
export class WebhookSender {
  private listeners?: { endpoints: Listener[]; until: number };

  constructor(
    /** Also handed to the hooks of `@Webhook`, which read facts with it. */
    readonly prisma: PrismaClient,
    private webhooks: Webhooks<Prisma.TransactionClient>,
    private endpoints: WebhookEndpoints,
    private features: FeaturesService
  ) {}

  /**
   * Resolves when the message is stored, not when it is delivered. It never
   * throws: the business action has happened, and a webhook must not undo
   * it.
   */
  async dispatch<Type extends WebhookEventType>(
    type: Type,
    data: WebhookEventData<Type>,
    { dedupeKey }: WebhookDispatchOptions = {}
  ): Promise<void> {
    try {
      // The kill switch.
      if (!(await this.features.isEnabled('webhooks'))) {
        return;
      }

      const listening = (await this.listening()).filter(
        ({ enabled, eventTypes }) =>
          enabled && (eventTypes.includes(type) || eventTypes.includes('*'))
      );

      // Cheap while nobody listens: nothing is written.
      if (!listening.length) {
        return;
      }

      const thin = parseWebhookEventData(type, data) as Record<string, unknown>;
      const messages: NewWebhookMessage[] = [];

      if (listening.some(({ tenant }) => tenant === null)) {
        messages.push({
          ...(dedupeKey ? { id: messageId(dedupeKey) } : {}),
          type,
          data: thin,
        });
      }

      if (listening.some(({ tenant }) => tenant === PERSONAL_DATA_TENANT)) {
        messages.push({
          ...(dedupeKey ? { id: messageId(`${dedupeKey}|personal`) } : {}),
          type,
          tenant: PERSONAL_DATA_TENANT,
          data: await this.withPersonalData(thin),
        });
      }

      await this.prisma.$transaction(async tx => {
        await this.webhooks.dispatch(tx, messages);
      });
      // Deliver now instead of at the worker's next look.
      this.webhooks.notify();
    } catch (error) {
      // The outbox still holds a message with this id: reported before.
      if (dedupeKey && isDuplicate(error)) {
        return;
      }

      logger('webhook').error(
        { err: error, type, dedupeKey },
        'Could not hand a webhook event to the outbox'
      );
    }
  }

  /** Call after an endpoint was created or changed in this process. */
  forgetSubscriptions() {
    this.listeners = undefined;
  }

  private async listening(): Promise<Listener[]> {
    if (this.listeners && this.listeners.until > Date.now()) {
      return this.listeners.endpoints;
    }

    const endpoints = await this.endpoints.list({ limit: ALL_ENDPOINTS });

    this.listeners = { endpoints, until: Date.now() + SUBSCRIPTIONS_CACHE_MS };

    return endpoints;
  }

  /**
   * Name and email of the user the event is about. Stored with the message
   * for as long as the delivery log keeps it (`WEBHOOK_RETENTION_DAYS`).
   */
  private async withPersonalData(data: Record<string, unknown>) {
    return typeof data['userId'] === 'string' ?
        {
          ...data,
          user: await this.prisma.user.findUnique({
            where: { id: data['userId'] },
            select: { firstName: true, name: true, email: true },
          }),
        }
      : data;
  }
}
