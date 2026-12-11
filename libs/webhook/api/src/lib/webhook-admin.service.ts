import { randomUUID } from 'crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  InvalidWebhookEndpointError,
  WebhookDeliveries,
  WebhookDeliveryDetails,
  WebhookEndpoint as StoredEndpoint,
  WebhookEndpointNotFoundError,
  WebhookEndpoints,
  WebhooksStorage,
  WebhookWorker,
} from '@nestjs/webhooks';
import { PrismaClient, WebhookEndpointSettings } from '@prisma/client';
import { CanGetUser, CanGetWebhooks } from '@wepublish/permissions';
import { getMaxTake } from '@wepublish/utils/api';
import {
  isWebhookEventType,
  WEBHOOK_EVENT_TYPES,
  WEBHOOK_EVENTS,
} from './event-catalogue';
import { PERSONAL_DATA_TENANT, tenantFor } from './webhook-config';
import { WebhookEndpointAccess } from './webhook-endpoint-access';
import { activeUsersWhoMay } from './webhook-recipients';
import { WebhookSender } from './webhook-sender';
import {
  WebhookDelivery,
  WebhookDeliveryFailureReason,
  WebhookDeliveryStatus,
  WebhookEndpoint,
  WebhookEndpointStatus,
} from './webhook.model';

export const DEFAULT_MAX_ENDPOINTS = 50;

/** Message ids of test events start with this; nothing happened. */
export const TEST_MESSAGE_PREFIX = 'msg_test_';

/** More endpoints than an instance may have. */
const ALL_ENDPOINTS = 1_000;

/** How many past messages `eventSamples` returns. */
export const EVENT_SAMPLE_COUNT = 3;

/** How far back in the delivery log `eventSamples` looks for them. */
const SAMPLE_SEARCH_DEPTH = 30;

/** What `eventSamples` shows while no message of a type was sent yet. */
export const EXAMPLE_MESSAGE_ID = 'msg_example';
const EXAMPLE_TIMESTAMP = '2026-12-08T09:30:00.000Z';

/** A message body with the id its `webhook-id` header carries. */
export type WebhookSampleMessage = {
  id: string;
  type: string;
  timestamp: string;
  data: Record<string, unknown>;
};

/** What a test event shows an endpoint with personal data. */
const EXAMPLE_USER = {
  firstName: 'Erika',
  name: 'Mustermann',
  email: 'erika.mustermann@example.com',
};

const DISABLED_BECAUSE: Record<string, string> = {
  gone: 'The receiver answered 410 Gone: it no longer wants these messages.',
  failing:
    'No message was accepted for five days. Check the receiver, then switch the endpoint on again.',
};

/**
 * Who is calling. An endpoint sends what this user may read; registered with
 * an API key, `userId` is the key's creator and the key is remembered too.
 */
export type WebhookActor = {
  userId: string;
  apiTokenId: string | null;
  permissions: string[];
};

export type WebhookEndpointInput = {
  url: string;
  description?: string | null;
  eventTypes: string[];
  includePersonalData?: boolean | null;
  notifyUserIds?: string[] | null;
};

export type WebhookEndpointChanges = Partial<
  Omit<WebhookEndpointInput, 'includePersonalData'>
>;

export type WebhookDeliveryFilter = {
  endpointId?: string | null;
  eventType?: string | null;
  status?: WebhookDeliveryStatus | null;
  take?: number | null;
  skip?: number | null;
};

type Settings = Pick<
  WebhookEndpointSettings,
  'createdById' | 'apiTokenId' | 'pausedReason' | 'notifyUserIds'
>;

const date = (epochMs: number) => new Date(epochMs);

const toEndpoint = (
  stored: StoredEndpoint,
  settings: Settings | null | undefined
): WebhookEndpoint => {
  const bySystem =
    stored.disabledReason === 'gone' || stored.disabledReason === 'failing';

  return {
    id: stored.id,
    createdAt: date(stored.createdAt),
    modifiedAt: date(stored.updatedAt),
    url: stored.url,
    description: stored.description ?? '',
    eventTypes: [...stored.eventTypes],
    includePersonalData: stored.tenant === PERSONAL_DATA_TENANT,
    status:
      stored.enabled ? WebhookEndpointStatus.active
      : bySystem ? WebhookEndpointStatus.disabled
      : WebhookEndpointStatus.paused,
    statusReason:
      stored.enabled ? null
      : bySystem ? DISABLED_BECAUSE[stored.disabledReason as string]
      : (settings?.pausedReason ?? null),
    createdById: settings?.createdById ?? null,
    apiTokenId: settings?.apiTokenId ?? null,
    failingSince:
      stored.failingSince === null ? null : date(stored.failingSince),
    notifyUserIds: [...(settings?.notifyUserIds ?? [])],
  };
};

const toDelivery = (
  stored: WebhookDeliveryDetails,
  endpoint: WebhookEndpoint | null
): WebhookDelivery => ({
  id: stored.id,
  createdAt: date(stored.createdAt),
  completedAt: stored.completedAt === null ? null : date(stored.completedAt),
  status: stored.status as WebhookDeliveryStatus,
  failureReason: stored.failureReason as WebhookDeliveryFailureReason | null,
  lastError: stored.lastError,
  attemptCount: stored.attempts,
  nextAttemptAt:
    stored.nextAttemptAt === null ? null : date(stored.nextAttemptAt),
  messageId: stored.messageId,
  endpointId: stored.endpointId,
  endpoint,
  event: {
    id: stored.message.id,
    createdAt: date(stored.message.createdAt),
    type: stored.message.type,
    payload: JSON.parse(stored.message.body).data,
    isTest: stored.message.id.startsWith(TEST_MESSAGE_PREFIX),
  },
  attempts: stored.history.map(attempt => ({
    id: `${stored.id}:${attempt.at}:${attempt.attempt}`,
    startedAt: date(attempt.at),
    durationMs: attempt.durationMs,
    responseStatus: attempt.statusCode,
    responseBody: attempt.response,
    error: attempt.error,
  })),
});

/**
 * What the editor and API keys do with endpoints and deliveries. The
 * endpoints, the delivery log and the sending are `@nestjs/webhooks`'s; this
 * adds whom an endpoint sends for and what its creator may subscribe to.
 */
@Injectable()
export class WebhookAdminService {
  constructor(
    private prisma: PrismaClient,
    private stored: WebhookEndpoints,
    private log: WebhookDeliveries,
    private storage: WebhooksStorage,
    private worker: WebhookWorker,
    private sender: WebhookSender,
    private access: WebhookEndpointAccess,
    private config: ConfigService
  ) {}

  /**
   * The whole catalogue: what exists is no secret (it is in the receiver
   * guide), but an endpoint only gets what its creator may read.
   */
  eventTypes(actor: Pick<WebhookActor, 'permissions'>) {
    return WEBHOOK_EVENT_TYPES.map(type => {
      const { description, permission, example } = WEBHOOK_EVENTS[type];

      return {
        type,
        description,
        permission: permission.id,
        permitted: actor.permissions.includes(permission.id),
        example,
      };
    });
  }

  /**
   * What an integration calls its connection: the host of the website, which
   * is how people know the publication.
   */
  instanceName(): string {
    try {
      return new URL(this.config.get<string>('WEBSITE_URL') ?? '').host;
    } catch {
      return 'We.Publish';
    }
  }

  /** Newest first. */
  async endpoints(): Promise<WebhookEndpoint[]> {
    const stored = await this.stored.list({ limit: ALL_ENDPOINTS });
    const settings = await this.prisma.webhookEndpointSettings.findMany({
      where: { id: { in: stored.map(({ id }) => id) } },
    });
    const byId = new Map(settings.map(one => [one.id, one]));

    return stored.map(endpoint => toEndpoint(endpoint, byId.get(endpoint.id)));
  }

  async endpoint(id: string): Promise<WebhookEndpoint> {
    return this.view(await this.require(id));
  }

  async createEndpoint(
    input: WebhookEndpointInput,
    actor: WebhookActor
  ): Promise<{ endpoint: WebhookEndpoint; secret: string }> {
    const eventTypes = this.checkedEventTypes(input.eventTypes, [], actor);
    const includePersonalData = input.includePersonalData ?? false;

    if (includePersonalData) {
      this.checkPersonalData(actor);
    }

    const notifyUserIds = await this.checkedNotifyUsers(
      input.notifyUserIds ?? [],
      []
    );

    const existing = await this.stored.list({ limit: ALL_ENDPOINTS });

    if (existing.length >= this.maxEndpoints) {
      throw new BadRequestException(
        `No more than ${this.maxEndpoints} webhook endpoints can be set up. Delete one that is no longer used.`
      );
    }

    const { secret, ...stored } = await this.refusing(() =>
      this.stored.create({
        url: input.url,
        description: input.description || null,
        eventTypes,
        tenant: tenantFor(includePersonalData),
      })
    );

    let settings: Settings;

    try {
      settings = await this.prisma.webhookEndpointSettings.create({
        data: {
          id: stored.id,
          includePersonalData,
          createdById: actor.userId,
          apiTokenId: actor.apiTokenId,
          notifyUserIds,
        },
      });
    } catch (error) {
      // Without its creator on record the endpoint could never send.
      await this.stored.delete(stored.id);

      throw error;
    }

    this.sender.forgetSubscriptions();

    return { endpoint: toEndpoint(stored, settings), secret };
  }

  /**
   * The endpoint keeps sending on behalf of whoever created it. Someone else
   * may still edit it, but can only add what they may read themselves; what
   * the creator may not read pauses the endpoint at the next send.
   */
  async updateEndpoint(
    id: string,
    input: WebhookEndpointChanges,
    actor: WebhookActor
  ): Promise<WebhookEndpoint> {
    const current = await this.require(id);

    if (input.notifyUserIds != null) {
      const settings = await this.prisma.webhookEndpointSettings.findUnique({
        where: { id },
        select: { notifyUserIds: true },
      });

      await this.prisma.webhookEndpointSettings.updateMany({
        where: { id },
        data: {
          notifyUserIds: await this.checkedNotifyUsers(
            input.notifyUserIds,
            settings?.notifyUserIds ?? []
          ),
        },
      });
    }

    const stored = await this.refusing(() =>
      this.stored.update(id, {
        ...(input.url != null && input.url !== current.url ?
          { url: input.url }
        : {}),
        ...(input.description != null ?
          { description: input.description || null }
        : {}),
        ...(input.eventTypes != null ?
          {
            eventTypes: this.checkedEventTypes(
              input.eventTypes,
              current.eventTypes,
              actor
            ),
          }
        : {}),
      })
    );

    this.changed(id);

    return this.view(stored);
  }

  /** Its deliveries stay in the log until they are as old as the retention. */
  async deleteEndpoint(id: string): Promise<WebhookEndpoint> {
    const endpoint = await this.endpoint(id);

    await this.stored.delete(id);
    await this.prisma.webhookEndpointSettings.deleteMany({ where: { id } });
    this.changed(id);

    return endpoint;
  }

  /**
   * For software that registered an endpoint with an API key and now takes
   * it away again. Anything the key did not register does not exist for it.
   */
  async deleteEndpointOfKey(id: string, apiTokenId: string): Promise<void> {
    const settings = await this.prisma.webhookEndpointSettings.findUnique({
      where: { id },
      select: { apiTokenId: true },
    });

    if (settings?.apiTokenId !== apiTokenId) {
      throw new NotFoundException(`Webhook endpoint ${id} was not found.`);
    }

    await this.deleteEndpoint(id);
  }

  /**
   * The newest messages of a type, as an endpoint of the caller would get
   * them: what an integration shows its user to map fields from. They come
   * from the delivery log, so only what was sent to some endpoint can be
   * shown; until then it is the catalogue's example.
   */
  async eventSamples(
    eventType: string,
    includePersonalData: boolean,
    actor: Pick<WebhookActor, 'permissions'>
  ): Promise<WebhookSampleMessage[]> {
    if (!isWebhookEventType(eventType)) {
      throw new BadRequestException(`Unknown event type: ${eventType}.`);
    }

    const { permission, example } = WEBHOOK_EVENTS[eventType];

    if (!actor.permissions.includes(permission.id)) {
      throw new ForbiddenException(
        `You may not read the data of ${eventType} events yourself (${permission.id}).`
      );
    }

    if (includePersonalData) {
      this.checkPersonalData(actor);
    }

    const samples: WebhookSampleMessage[] = [];
    // One fact is two messages when endpoints with and without personal
    // data listen, and one message has a delivery per endpoint.
    const shown = new Set<string>();

    for (const { id } of await this.log.list({
      type: eventType,
      limit: SAMPLE_SEARCH_DEPTH,
    })) {
      const details = await this.log.get(id);

      if (!details || details.message.id.startsWith(TEST_MESSAGE_PREFIX)) {
        continue;
      }

      const { timestamp, data } = JSON.parse(details.message.body);
      const thin = { ...data };

      delete thin.user;
      const fact = `${timestamp}|${JSON.stringify(thin)}`;

      if (shown.has(fact)) {
        continue;
      }

      shown.add(fact);
      samples.push({
        id: details.message.id,
        type: eventType,
        timestamp,
        data:
          !includePersonalData ? thin
          : details.tenant === PERSONAL_DATA_TENANT ? data
          : await this.sender.withPersonalData(thin),
      });

      if (samples.length === EVENT_SAMPLE_COUNT) {
        break;
      }
    }

    return samples.length ? samples : (
        [
          {
            id: EXAMPLE_MESSAGE_ID,
            type: eventType,
            timestamp: EXAMPLE_TIMESTAMP,
            data: {
              ...example,
              ...(includePersonalData && 'userId' in example ?
                { user: EXAMPLE_USER }
              : {}),
            },
          },
        ]
      );
  }

  /**
   * Nothing is sent and nothing is kept: what happens while an endpoint is
   * paused does not reach it later.
   */
  async pauseEndpoint(id: string): Promise<WebhookEndpoint> {
    const current = await this.endpoint(id);

    if (current.status === WebhookEndpointStatus.disabled) {
      throw new BadRequestException(
        'The endpoint is switched off. Resume it to switch it on again.'
      );
    }

    const stored = await this.stored.update(id, { enabled: false });

    await this.prisma.webhookEndpointSettings.updateMany({
      where: { id },
      data: { pausedReason: null },
    });
    this.changed(id);

    return this.view(stored);
  }

  /** Switches a paused or switched-off endpoint on. */
  async resumeEndpoint(id: string): Promise<WebhookEndpoint> {
    await this.require(id);

    const stored = await this.stored.update(id, { enabled: true });

    await this.prisma.webhookEndpointSettings.updateMany({
      where: { id },
      data: { pausedReason: null },
    });
    this.changed(id);

    return this.view(stored);
  }

  /**
   * Replaces the signing secret. For a day every message carries both
   * signatures, so the receiver can switch without losing one.
   */
  async rotateSecret(
    id: string
  ): Promise<{ endpoint: WebhookEndpoint; secret: string }> {
    const endpoint = await this.endpoint(id);
    const secret = await this.stored.rotateSecret(id);

    return { endpoint, secret };
  }

  /**
   * Sends the catalogue's example of one event type to this endpoint alone.
   * It goes the way of every message (the access rule, signature, delivery
   * log), and the receiver cannot tell it from a real one except by the ids
   * in it, which do not exist.
   */
  async sendTestEvent(id: string, eventType: string): Promise<WebhookDelivery> {
    const endpoint = await this.require(id);

    if (!endpoint.enabled) {
      throw new BadRequestException(
        'A test event can only be sent to an endpoint that is switched on.'
      );
    }

    if (
      !isWebhookEventType(eventType) ||
      !endpoint.eventTypes.includes(eventType)
    ) {
      throw new BadRequestException(
        `The endpoint does not subscribe to "${eventType}".`
      );
    }

    const now = Date.now();
    const example: Record<string, unknown> = WEBHOOK_EVENTS[eventType].example;
    const unique = randomUUID().replaceAll('-', '');
    // `Webhooks.dispatch` sends to every endpoint that listens. A test goes
    // to one, so its message and delivery are put into the package's store
    // directly, in the shape `dispatch` and its fan-out give them.
    const message = {
      id: `${TEST_MESSAGE_PREFIX}${unique}`,
      type: eventType,
      tenant: endpoint.tenant,
      body: JSON.stringify({
        type: eventType,
        timestamp: new Date(now).toISOString(),
        data:
          (
            endpoint.tenant === PERSONAL_DATA_TENANT &&
            typeof example['userId'] === 'string'
          ) ?
            { ...example, user: EXAMPLE_USER }
          : example,
      }),
      createdAt: now,
    };
    const deliveryId = `dlv_${unique}`;

    await this.storage.deliveries.createDeliveries(message, [
      {
        id: deliveryId,
        messageId: message.id,
        endpointId: id,
        tenant: endpoint.tenant,
        type: eventType,
        status: 'pending',
        attempts: 0,
        nextAttemptAt: now,
        lastAttemptAt: null,
        lastStatusCode: null,
        lastError: null,
        failureReason: null,
        createdAt: now,
        completedAt: null,
      },
    ]);
    this.worker.notify();

    return this.delivery(deliveryId);
  }

  /**
   * Sends a delivery again, with the message id it had: a receiver that
   * de-duplicates will see a repeat.
   */
  async redeliver(id: string): Promise<WebhookDelivery> {
    const delivery = await this.delivery(id);

    if (!delivery.endpoint) {
      throw new BadRequestException('The endpoint was deleted.');
    }

    this.assertSwitchedOn(delivery.endpoint);

    if (!(await this.log.retry(id))) {
      throw new BadRequestException(
        'The delivery is being sent right now. Try again in a moment.'
      );
    }

    return this.delivery(id);
  }

  /** Returns how many deliveries were queued again. */
  async redeliverFailed(endpointId: string, since: Date): Promise<number> {
    this.assertSwitchedOn(await this.endpoint(endpointId));

    return this.log.retry({ endpointId, status: 'failed', since });
  }

  /**
   * Newest first. The package's log cannot be counted, so one more than
   * asked for is read to know whether there is a next page.
   */
  async deliveries(filter: WebhookDeliveryFilter) {
    const take = getMaxTake(filter.take ?? 10);
    const skip = filter.skip ?? 0;
    const [found, endpoints] = await Promise.all([
      this.log.list({
        ...(filter.endpointId ? { endpointId: filter.endpointId } : {}),
        ...(filter.status ? { status: filter.status } : {}),
        ...(filter.eventType ? { type: filter.eventType } : {}),
        limit: take + 1,
        offset: skip,
      }),
      this.endpoints(),
    ]);
    const hasNextPage = found.length > take;
    const byId = new Map(endpoints.map(endpoint => [endpoint.id, endpoint]));
    const nodes = (
      await Promise.all(found.slice(0, take).map(({ id }) => this.log.get(id)))
    )
      .filter(details => details !== undefined)
      .map(details =>
        toDelivery(details, byId.get(details.endpointId) ?? null)
      );

    return {
      nodes,
      totalCount: skip + nodes.length + (hasNextPage ? 1 : 0),
      pageInfo: {
        hasPreviousPage: skip > 0,
        hasNextPage,
        startCursor: nodes[0]?.id,
        endCursor: nodes[nodes.length - 1]?.id,
      },
    };
  }

  async delivery(id: string): Promise<WebhookDelivery> {
    const details = await this.log.get(id);

    if (!details) {
      throw new NotFoundException(`Webhook delivery ${id} was not found.`);
    }

    const stored = await this.stored.get(details.endpointId);

    return toDelivery(details, stored ? await this.view(stored) : null);
  }

  private get maxEndpoints() {
    const configured = Number(this.config.get('WEBHOOK_MAX_ENDPOINTS'));

    return Number.isInteger(configured) && configured > 0 ?
        configured
      : DEFAULT_MAX_ENDPOINTS;
  }

  private async require(id: string): Promise<StoredEndpoint> {
    const stored = await this.stored.get(id);

    if (!stored) {
      throw new NotFoundException(`Webhook endpoint ${id} was not found.`);
    }

    return stored;
  }

  private async view(stored: StoredEndpoint): Promise<WebhookEndpoint> {
    return toEndpoint(
      stored,
      await this.prisma.webhookEndpointSettings.findUnique({
        where: { id: stored.id },
      })
    );
  }

  /** What the package refuses about an endpoint is the caller's mistake. */
  private async refusing<Result>(run: () => Promise<Result>): Promise<Result> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof InvalidWebhookEndpointError) {
        throw new BadRequestException(error.message);
      }

      if (error instanceof WebhookEndpointNotFoundError) {
        throw new NotFoundException(error.message);
      }

      throw error;
    }
  }

  private assertSwitchedOn(endpoint: WebhookEndpoint) {
    if (endpoint.status !== WebhookEndpointStatus.active) {
      throw new BadRequestException(
        'The endpoint is not switched on. Resume it before redelivering.'
      );
    }
  }

  private changed(endpointId: string) {
    this.sender.forgetSubscriptions();
    this.access.forget(endpointId);
  }

  /**
   * Who can be chosen to get a mail when an endpoint stops sending: the
   * active users who may see webhooks.
   */
  async notifiableUserIds(): Promise<string[]> {
    return (await activeUsersWhoMay(this.prisma, CanGetWebhooks.id)).map(
      ({ id }) => id
    );
  }

  /** People the endpoint has already are kept without asking again. */
  private async checkedNotifyUsers(
    wanted: string[],
    current: string[]
  ): Promise<string[]> {
    const unique = [...new Set(wanted)];
    const added = unique.filter(id => !current.includes(id));
    const allowed = new Set(
      added.length ?
        (
          await activeUsersWhoMay(this.prisma, CanGetWebhooks.id, added)
        ).map(({ id }) => id)
      : []
    );
    const refused = added.filter(id => !allowed.has(id));

    if (refused.length) {
      throw new BadRequestException(
        `Only active users who may see webhooks (${CanGetWebhooks.id}) can be told about an endpoint. Not possible for: ${refused.join(', ')}.`
      );
    }

    return unique;
  }

  private checkPersonalData(actor: Pick<WebhookActor, 'permissions'>) {
    if (!actor.permissions.includes(CanGetUser.id)) {
      throw new ForbiddenException(
        `Names and email addresses can only be added by someone who may read users (${CanGetUser.id}).`
      );
    }
  }

  /** Types the endpoint has already are kept without asking again. */
  private checkedEventTypes(
    wanted: string[],
    current: readonly string[],
    actor: WebhookActor
  ): string[] {
    const eventTypes = [...new Set(wanted)];

    if (!eventTypes.length) {
      throw new BadRequestException('Choose at least one event type.');
    }

    const added = eventTypes.filter(type => !current.includes(type));
    const unknown = added.filter(type => !isWebhookEventType(type));

    if (unknown.length) {
      throw new BadRequestException(
        `Unknown event type: ${unknown.join(', ')}.`
      );
    }

    const refused = added.filter(
      type =>
        isWebhookEventType(type) &&
        !actor.permissions.includes(WEBHOOK_EVENTS[type].permission.id)
    );

    if (refused.length) {
      throw new ForbiddenException(
        `You may not read the data of these events yourself: ${refused.join(', ')}.`
      );
    }

    return eventTypes;
  }
}
