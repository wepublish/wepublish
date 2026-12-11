import {
  CanGetArticle,
  CanGetGiftCodes,
  CanGetInvoice,
  CanGetPage,
  CanGetSubscription,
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

/** Which subscription, whose, and of which plan: on every subscription event. */
const subscriptionFacts = {
  subscriptionId: z.string().min(1),
  userId: z.string().min(1),
  memberPlanId: z.string().min(1),
};

const subscriptionExample = {
  subscriptionId: '0193a1c2-b4c5-7d6e-8f70-8192a3b4c5d6',
  userId: '0193a1c2-7d3e-7b1a-9c55-2f4f6f0f8a10',
  memberPlanId: '0192f0aa-3c4d-7e5f-8a6b-7c8d9e0f1a2b',
};

const invoiceExampleId = '0193a1c2-c6d7-7e8f-8a91-a2b3c4d5e6f7';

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
   * Subscription and invoice events say that something happened and to
   * whom, never how much or how it was paid. A receiver that needs more
   * reads it through the API with its own permissions.
   */
  'subscription.created': define({
    description:
      'A subscription was created here, with its first invoice. It is not paid yet: that is subscription.activated. Imported subscriptions do not fire.',
    permission: CanGetSubscription,
    schema: z
      .object({
        ...subscriptionFacts,
        origin: z.enum([
          'checkout',
          'checkout-confirmation',
          'staff',
          'upgrade',
          'gift',
        ]),
        startsAt: z.string().datetime(),
        createdAt: z.string().datetime(),
      })
      .strict(),
    example: {
      ...subscriptionExample,
      origin: 'checkout',
      startsAt: '2026-12-08T09:30:00.000Z',
      createdAt: '2026-12-08T09:30:00.000Z',
    },
  }),
  'subscription.activated': define({
    description:
      'The first period of a subscription was paid. Fires once per subscription, and not for imported subscriptions, whose first payment here is a renewal.',
    permission: CanGetSubscription,
    schema: z
      .object({
        ...subscriptionFacts,
        invoiceId: z.string().min(1),
        paidUntil: z.string().datetime().nullable(),
        activatedAt: z.string().datetime(),
      })
      .strict(),
    example: {
      ...subscriptionExample,
      invoiceId: invoiceExampleId,
      paidUntil: '2027-12-07T23:00:00.000Z',
      activatedAt: '2026-12-08T09:31:10.000Z',
    },
  }),
  'subscription.renewed': define({
    description:
      'A further period of a subscription was paid. Fires once per paid invoice.',
    permission: CanGetSubscription,
    schema: z
      .object({
        ...subscriptionFacts,
        invoiceId: z.string().min(1),
        paidUntil: z.string().datetime().nullable(),
        renewedAt: z.string().datetime(),
      })
      .strict(),
    example: {
      ...subscriptionExample,
      invoiceId: invoiceExampleId,
      paidUntil: '2028-12-07T23:00:00.000Z',
      renewedAt: '2027-12-01T04:12:00.000Z',
    },
  }),
  'subscription.cancelled': define({
    description:
      'A cancellation was recorded for a subscription. It takes effect on effectiveDate, which is often in the future (the end of the paid period); nothing fires when that day comes.',
    permission: CanGetSubscription,
    schema: z
      .object({
        ...subscriptionFacts,
        reason: z.enum([
          'none',
          'userSelfDeactivated',
          'invoiceNotPaid',
          'userReplacedSubscription',
          'chargeback',
          'expired',
        ]),
        effectiveDate: z.string().datetime(),
        replacedBySubscriptionId: z.string().min(1).nullable(),
        cancelledAt: z.string().datetime(),
      })
      .strict(),
    example: {
      ...subscriptionExample,
      reason: 'userSelfDeactivated',
      effectiveDate: '2027-12-07T23:00:00.000Z',
      replacedBySubscriptionId: null,
      cancelledAt: '2027-06-14T08:05:00.000Z',
    },
  }),
  'subscription.reactivated': define({
    description:
      'A recorded cancellation was lifted: by staff, by the subscriber, by a payment that arrived after the subscription had been cancelled as unpaid, or because an upgrade was reverted.',
    permission: CanGetSubscription,
    schema: z
      .object({
        ...subscriptionFacts,
        reason: z.enum(['staff', 'user', 'payment', 'upgrade-reverted']),
        reactivatedAt: z.string().datetime(),
      })
      .strict(),
    example: {
      ...subscriptionExample,
      reason: 'user',
      reactivatedAt: '2027-06-15T10:00:00.000Z',
    },
  }),
  'invoice.paid': define({
    description:
      'An invoice was paid: a subscription period, or a one-off purchase such as a gift code (then subscriptionId is null). Fires once per invoice.',
    permission: CanGetInvoice,
    schema: z
      .object({
        invoiceId: z.string().min(1),
        subscriptionId: z.string().min(1).nullable(),
        userId: z.string().min(1).nullable(),
        paidAt: z.string().datetime(),
      })
      .strict(),
    example: {
      invoiceId: invoiceExampleId,
      subscriptionId: subscriptionExample.subscriptionId,
      userId: subscriptionExample.userId,
      paidAt: '2026-12-08T09:31:10.000Z',
    },
  }),
  /**
   * Gift code events never carry the code: whoever reads it can redeem it.
   */
  'gift_code.purchased': define({
    description:
      'A gift code that was bought has been paid and issued. Codes created by staff do not fire.',
    permission: CanGetGiftCodes,
    schema: z
      .object({
        giftCodeId: z.string().min(1),
        offerId: z.string().min(1),
        memberPlanId: z.string().min(1),
        /** The buyer. */
        userId: z.string().min(1).nullable(),
        invoiceId: z.string().min(1).nullable(),
        issuedAt: z.string().datetime(),
        expiresAt: z.string().datetime().nullable(),
      })
      .strict(),
    example: {
      giftCodeId: '0193a1c2-d8e9-7fa0-8b12-c3d4e5f6a7b8',
      offerId: '0192f0aa-5e6f-7a7b-8c8d-9e0f1a2b3c4d',
      memberPlanId: subscriptionExample.memberPlanId,
      userId: subscriptionExample.userId,
      invoiceId: invoiceExampleId,
      issuedAt: '2026-12-08T09:31:10.000Z',
      expiresAt: '2027-12-08T09:31:10.000Z',
    },
  }),
  'gift_code.redeemed': define({
    description:
      'A gift code was redeemed: it started a subscription, extended one by a period, or paid an open invoice of one.',
    permission: CanGetGiftCodes,
    schema: z
      .object({
        giftCodeId: z.string().min(1),
        memberPlanId: z.string().min(1),
        /** Who redeemed it. */
        userId: z.string().min(1),
        action: z.enum([
          'createdSubscription',
          'extendedSubscription',
          'paidInvoice',
        ]),
        subscriptionId: z.string().min(1),
        invoiceId: z.string().min(1),
        redeemedAt: z.string().datetime(),
      })
      .strict(),
    example: {
      giftCodeId: '0193a1c2-d8e9-7fa0-8b12-c3d4e5f6a7b8',
      memberPlanId: subscriptionExample.memberPlanId,
      userId: '0193a1c2-e0f1-7a2b-8c3d-4e5f6a7b8c9d',
      action: 'createdSubscription',
      subscriptionId: subscriptionExample.subscriptionId,
      invoiceId: invoiceExampleId,
      redeemedAt: '2026-12-24T18:00:00.000Z',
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
