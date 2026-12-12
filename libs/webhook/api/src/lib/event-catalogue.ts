import { CanGetUser, Permission } from '@wepublish/permissions';
import { z } from 'zod';

type EventDefinition<Schema extends z.ZodTypeAny> = {
  /** Shown in the editor's catalogue and in the receiver guide. */
  description: string;
  /**
   * What an endpoint's creator must be allowed to read for the event to be
   * sent to that endpoint.
   */
  permission: Permission;
  /** The `data` of the message. Strict: undeclared fields are refused. */
  schema: Schema;
  example: z.infer<Schema>;
};

const define = <Schema extends z.ZodTypeAny>(
  definition: EventDefinition<Schema>
) => definition;

/**
 * Every event a receiver can subscribe to. Payloads are thin: ids and facts
 * about the event, never an address, payment detail or token. An endpoint
 * that opted in gets the name and email of `data.userId` added when the
 * message is sent (see the dispatcher), so they are not declared here.
 */
export const WEBHOOK_EVENTS = {
  'user.created': define({
    description:
      'A user account was created: by signing up, by a first single sign-on login, or by staff.',
    permission: CanGetUser,
    schema: z
      .object({
        userId: z.string().min(1),
        origin: z.enum(['signup', 'sso', 'staff']),
        createdAt: z.string().datetime(),
      })
      .strict(),
    example: {
      userId: '0193a1c2-7d3e-7b1a-9c55-2f4f6f0f8a10',
      origin: 'signup',
      createdAt: '2026-12-08T09:30:00.000Z',
    },
  }),
} as const;

export type WebhookEventType = keyof typeof WEBHOOK_EVENTS;

export type WebhookEventData<Type extends WebhookEventType> = z.infer<
  (typeof WEBHOOK_EVENTS)[Type]['schema']
>;

export const WEBHOOK_EVENT_TYPES = Object.keys(
  WEBHOOK_EVENTS
) as WebhookEventType[];

export const isWebhookEventType = (type: string): type is WebhookEventType =>
  Object.prototype.hasOwnProperty.call(WEBHOOK_EVENTS, type);

/** Returns the data as the schema accepts it; throws when it does not fit. */
export const parseWebhookEventData = <Type extends WebhookEventType>(
  type: Type,
  data: unknown
): WebhookEventData<Type> =>
  WEBHOOK_EVENTS[type].schema.parse(data) as WebhookEventData<Type>;

/** The body of a delivered message, before personal data is added. */
export type WebhookMessage = {
  type: string;
  timestamp: string;
  data: Record<string, unknown>;
};
