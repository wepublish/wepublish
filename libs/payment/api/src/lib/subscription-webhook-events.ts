import { PrismaClient, Subscription } from '@prisma/client';
import {
  Webhook,
  WebhookContext,
  WebhookEventData,
} from '@wepublish/webhook/api';

/**
 * The webhooks about the state of a subscription, as decorators for the
 * methods that change it. They live here because this is the lowest lib
 * that all those methods share (membership, upgrade, the nightly job, gift
 * codes, and the payment callbacks).
 *
 * A subscription is cancelled when it has a `SubscriptionDeactivation`
 * record. The decorators read that record before and after the method and
 * report the difference, so a method does not have to say what it did, and
 * one that changes nothing reports nothing.
 */

export type SubscriptionCreatedOrigin =
  WebhookEventData<'subscription.created'>['origin'];

export type SubscriptionReactivatedReason =
  WebhookEventData<'subscription.reactivated'>['reason'];

type Awaitable<Value> = Value | Promise<Value>;
type Maybe<Value> = Value | null | undefined;

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyArgs = any[];
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Finds the subscription a call is about; nothing for "none". */
type SubscriptionIdOf<Args extends unknown[]> = (
  context: WebhookContext<Args>
) => Awaitable<Maybe<string>>;

type CancellationState = {
  subscriptionId: string;
  userId: string;
  memberPlanId: string;
  cancellation: {
    id: string;
    date: Date;
    reason: WebhookEventData<'subscription.cancelled'>['reason'];
    replacedBySubscriptionId: string | null;
  } | null;
};

const readCancellation = async (
  prisma: PrismaClient,
  subscriptionId: Maybe<string>
): Promise<CancellationState | null> => {
  if (!subscriptionId) {
    return null;
  }

  const subscription = await prisma.subscription.findUnique({
    where: { id: subscriptionId },
    select: {
      id: true,
      userID: true,
      memberPlanID: true,
      deactivation: { select: { id: true, date: true, reason: true } },
      replacedBy: {
        select: { id: true },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
    },
  });

  if (!subscription) {
    return null;
  }

  const { deactivation } = subscription;

  return {
    subscriptionId: subscription.id,
    userId: subscription.userID,
    memberPlanId: subscription.memberPlanID,
    cancellation: deactivation && {
      ...deactivation,
      replacedBySubscriptionId:
        deactivation.reason === 'userReplacedSubscription' ?
          (subscription.replacedBy[0]?.id ?? null)
        : null,
    },
  };
};

/**
 * The cancellation record a payload is about. Its id names the fact for the
 * dedupe key, and the payload does not carry it.
 */
const recordOf = new WeakMap<object, string>();

const about = <Data extends object>(recordId: string, data: Data) => {
  recordOf.set(data, recordId);

  return data;
};

const cancellationBefore =
  <Args extends unknown[]>(subscriptionIdOf: SubscriptionIdOf<Args>) =>
  async (context: WebhookContext<Args>) =>
    readCancellation(context.prisma, await subscriptionIdOf(context));

/**
 * `subscription.cancelled`, for a method that may record a cancellation.
 * Fires when the subscription has a cancellation afterwards that was not
 * there before, or whose reason changed (cancelled by the subscriber, then
 * charged back). The key names the record and its reason, so two processes
 * that record the same cancellation report it once.
 *
 * `reason` is for the method that knows better than the record: the nightly
 * job stores an expired subscription as `userSelfDeactivated`.
 */
export const SubscriptionCancelledWebhook = <Args extends unknown[] = AnyArgs>(
  subscriptionIdOf: SubscriptionIdOf<Args>,
  { reason }: { reason?: 'expired' } = {}
) =>
  Webhook<
    'subscription.cancelled',
    Args,
    unknown,
    CancellationState | null
  >('subscription.cancelled', {
    before: cancellationBefore(subscriptionIdOf),
    after: async ({ prisma, before }) => {
      const now = await readCancellation(prisma, before?.subscriptionId);
      const recorded = now?.cancellation;
      const known = before?.cancellation;

      if (
        !now ||
        !recorded ||
        (known?.id === recorded.id && known.reason === recorded.reason)
      ) {
        return null;
      }

      return about(recorded.id, {
        subscriptionId: now.subscriptionId,
        userId: now.userId,
        memberPlanId: now.memberPlanId,
        reason: reason ?? recorded.reason,
        effectiveDate: recorded.date.toISOString(),
        replacedBySubscriptionId: recorded.replacedBySubscriptionId,
        cancelledAt: new Date().toISOString(),
      });
    },
    dedupeKey: data =>
      `subscription.cancelled:${recordOf.get(data)}:${data.reason}`,
  });

/**
 * `subscription.reactivated`, for a method that may lift a cancellation.
 * Fires when the subscription had a cancellation before and has none
 * afterwards. `reason` says who lifted it, fixed or read from the call.
 */
export const SubscriptionReactivatedWebhook = <
  Args extends unknown[] = AnyArgs,
>(
  subscriptionIdOf: SubscriptionIdOf<Args>,
  reason:
    | SubscriptionReactivatedReason
    | ((context: WebhookContext<Args>) => SubscriptionReactivatedReason)
) =>
  Webhook<
    'subscription.reactivated',
    Args,
    unknown,
    CancellationState | null
  >('subscription.reactivated', {
    before: cancellationBefore(subscriptionIdOf),
    after: async context => {
      const { prisma, before } = context;

      if (!before?.cancellation) {
        return null;
      }

      const now = await readCancellation(prisma, before.subscriptionId);

      if (!now || now.cancellation) {
        return null;
      }

      return about(before.cancellation.id, {
        subscriptionId: now.subscriptionId,
        userId: now.userId,
        memberPlanId: now.memberPlanId,
        reason:
          typeof reason === 'function' ?
            reason({ ...context, before: undefined })
          : reason,
        reactivatedAt: new Date().toISOString(),
      });
    },
    dedupeKey: data => `subscription.reactivated:${recordOf.get(data)}`,
  });

type CreatedSubscription = Pick<
  Subscription,
  'id' | 'userID' | 'memberPlanID' | 'startsAt' | 'createdAt'
>;

/**
 * `subscription.created`, for a method that creates a subscription. The
 * hook picks the subscription and where it comes from out of the call.
 * Without an origin nothing fires: the method may still discard the
 * subscription, and a later one reports it (gift redemption, once the code
 * has paid).
 */
export const SubscriptionCreatedWebhook = <
  Args extends unknown[] = AnyArgs,
  Result = unknown,
>(
  created: (context: WebhookContext<Args, Result>) => Maybe<{
    subscription: Maybe<CreatedSubscription>;
    origin: Maybe<SubscriptionCreatedOrigin>;
  }>
) =>
  Webhook<'subscription.created', Args, Result>('subscription.created', {
    after: context => {
      const { subscription, origin } = created(context) ?? {};

      return (
        subscription &&
        origin && {
          subscriptionId: subscription.id,
          userId: subscription.userID,
          memberPlanId: subscription.memberPlanID,
          origin,
          startsAt: subscription.startsAt.toISOString(),
          createdAt: subscription.createdAt.toISOString(),
        }
      );
    },
    dedupeKey: data => `subscription.created:${data.subscriptionId}`,
  });
