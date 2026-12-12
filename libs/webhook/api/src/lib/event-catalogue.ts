import {
  CanGetArticle,
  CanGetPage,
  CanGetUser,
  Permission,
} from '@wepublish/permissions';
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

const publicAuthor = z.object({ id: z.string(), name: z.string() }).strict();
const publicTag = z.object({ id: z.string(), tag: z.string() }).strict();
const unpublishReason = z.enum(['unpublished', 'deleted']);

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
  /**
   * Content events carry what the website shows of the item anyway: a public
   * snapshot, so a receiver can post or index it without calling back.
   */
  'article.published': define({
    description:
      'An article that was not public became public: first publication, or again after it had been unpublished. Publishing a new version of an article that is already public does not fire. A publication scheduled for later is announced when it is scheduled, with the future time in publishedAt.',
    permission: CanGetArticle,
    schema: z
      .object({
        articleId: z.string().min(1),
        url: z.string().url(),
        title: z.string().nullable(),
        preTitle: z.string().nullable(),
        lead: z.string().nullable(),
        authors: z.array(publicAuthor),
        tags: z.array(publicTag),
        imageUrl: z.string().url().nullable(),
        publishedAt: z.string().datetime(),
      })
      .strict(),
    example: {
      articleId: '0193a1c2-9f10-7c44-8a51-6d2b7e1f0c33',
      url: 'https://example.com/a/the-first-snow',
      title: 'The first snow',
      preTitle: 'Weather',
      lead: 'It arrived overnight and stayed until noon.',
      authors: [{ id: '0192f0aa-1b2c-7d3e-8f40-51a2b3c4d5e6', name: 'Ada Lovelace' }],
      tags: [{ id: '0192f0aa-77aa-7bbb-8ccc-0d1e2f3a4b5c', tag: 'Winter' }],
      imageUrl: 'https://media.example.com/0193a1c2/snow.jpg',
      publishedAt: '2026-12-08T06:00:00.000Z',
    },
  }),
  'article.unpublished': define({
    description:
      'A public article was taken offline: unpublished, or deleted. The URL no longer shows it.',
    permission: CanGetArticle,
    schema: z
      .object({
        articleId: z.string().min(1),
        url: z.string().url(),
        title: z.string().nullable(),
        reason: unpublishReason,
        unpublishedAt: z.string().datetime(),
      })
      .strict(),
    example: {
      articleId: '0193a1c2-9f10-7c44-8a51-6d2b7e1f0c33',
      url: 'https://example.com/a/the-first-snow',
      title: 'The first snow',
      reason: 'unpublished',
      unpublishedAt: '2026-12-09T14:12:00.000Z',
    },
  }),
  'page.published': define({
    description:
      'A page that was not public became public: first publication, or again after it had been unpublished. Publishing a new version of a page that is already public does not fire. A publication scheduled for later is announced when it is scheduled, with the future time in publishedAt.',
    permission: CanGetPage,
    schema: z
      .object({
        pageId: z.string().min(1),
        url: z.string().url(),
        title: z.string().nullable(),
        description: z.string().nullable(),
        tags: z.array(publicTag),
        imageUrl: z.string().url().nullable(),
        publishedAt: z.string().datetime(),
      })
      .strict(),
    example: {
      pageId: '0193a1c2-a2b3-7c4d-8e5f-60718293a4b5',
      url: 'https://example.com/about',
      title: 'About us',
      description: 'Who we are and how to reach us.',
      tags: [],
      imageUrl: null,
      publishedAt: '2026-12-08T06:00:00.000Z',
    },
  }),
  'page.unpublished': define({
    description:
      'A public page was taken offline: unpublished, or deleted. The URL no longer shows it.',
    permission: CanGetPage,
    schema: z
      .object({
        pageId: z.string().min(1),
        url: z.string().url(),
        title: z.string().nullable(),
        reason: unpublishReason,
        unpublishedAt: z.string().datetime(),
      })
      .strict(),
    example: {
      pageId: '0193a1c2-a2b3-7c4d-8e5f-60718293a4b5',
      url: 'https://example.com/about',
      title: 'About us',
      reason: 'deleted',
      unpublishedAt: '2026-12-09T14:12:00.000Z',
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
