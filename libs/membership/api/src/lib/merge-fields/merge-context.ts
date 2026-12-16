import { PrismaClient } from '@prisma/client';

export type MergeSubscription = {
  id: string;
  memberPlanID: string;
  confirmed: boolean;
  paidUntil: Date | null;
  startsAt: Date;
  autoRenew: boolean;
  memberPlan: { slug: string };
  paymentMethod: { slug: string; gracePeriod: number };
  deactivation: { id: string } | null;
  replacesSubscriptionID: string | null;
};

export type MergeUser = {
  id: string;
  email: string;
  firstName: string | null;
  name: string;
};

/**
 * What a merge-field expression reads: the user and their confirmed
 * subscriptions. The Mailchimp sync and the newsletter build it the same way,
 * so both channels see the same data.
 */
export type MergeContext = {
  user: MergeUser;
  subscriptions: MergeSubscription[];
  currentSubscription?: MergeSubscription;
  lastSubscription?: MergeSubscription;
};

const byPaidUntilDesc = (a: MergeSubscription, b: MergeSubscription) =>
  (b.paidUntil?.getTime() ?? 0) - (a.paidUntil?.getTime() ?? 0);

/**
 * currentSubscription: the longest running one without a deactivation, or one
 * still paid. A paidUntil in the past is fine (grace period, pending renewal).
 * lastSubscription includes deactivated ones, so active_abo (-1) and
 * retarget flag churned users too.
 */
export const toMergeContext = (
  user: MergeUser,
  subscriptions: MergeSubscription[],
  now = new Date()
): MergeContext => {
  const sorted = [...subscriptions].sort(byPaidUntilDesc);

  return {
    user,
    subscriptions,
    currentSubscription: sorted.find(
      s => !s.deactivation || (s.paidUntil && s.paidUntil > now)
    ),
    lastSubscription: sorted[0],
  };
};

export const mergeUserSelect = {
  id: true,
  email: true,
  firstName: true,
  name: true,
} as const;

export const mergeSubscriptionSelect = {
  id: true,
  userID: true,
  memberPlanID: true,
  confirmed: true,
  paidUntil: true,
  startsAt: true,
  autoRenew: true,
  memberPlan: { select: { slug: true } },
  paymentMethod: { select: { slug: true, gracePeriod: true } },
  deactivation: { select: { id: true } },
  replacesSubscriptionID: true,
} as const;

/**
 * The merge contexts of the given users, or of every active user when no ids
 * are given (the sync). Keyed by user id, in the order the users came.
 */
export const loadMergeContexts = async (
  prisma: PrismaClient,
  userIds?: string[]
): Promise<Map<string, MergeContext>> => {
  const users = await prisma.user.findMany({
    where: userIds ? { id: { in: userIds } } : { active: true },
    select: mergeUserSelect,
  });

  const subscriptions = await prisma.subscription.findMany({
    where:
      userIds ?
        { confirmed: true, userID: { in: userIds } }
      : { confirmed: true },
    select: mergeSubscriptionSelect,
  });

  const byUser = new Map<string, MergeSubscription[]>();

  for (const subscription of subscriptions) {
    const list = byUser.get(subscription.userID) ?? [];
    list.push(subscription as MergeSubscription);
    byUser.set(subscription.userID, list);
  }

  const now = new Date();

  return new Map(
    users.map(user => [
      user.id,
      toMergeContext(user, byUser.get(user.id) ?? [], now),
    ])
  );
};

export const loadMergeContext = async (
  prisma: PrismaClient,
  userId: string
): Promise<MergeContext | null> =>
  (await loadMergeContexts(prisma, [userId])).get(userId) ?? null;
