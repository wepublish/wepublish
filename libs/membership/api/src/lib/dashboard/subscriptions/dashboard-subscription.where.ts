import { Prisma, SubscriptionDeactivationReason } from '@prisma/client';
import { endOfDay, startOfDay, subDays } from 'date-fns';

const ONE_DAY_IN_MS = 24 * 60 * 60 * 1000;

export const isFutureDay = (day: Date) =>
  day > new Date(new Date().getTime() + ONE_DAY_IN_MS);

const withinDays = (firstDay: Date, lastDay: Date) => ({
  gte: startOfDay(firstDay),
  lte: endOfDay(lastDay),
});

const memberPlanWhere = (
  memberPlanIds: string[]
): Prisma.SubscriptionWhereInput =>
  memberPlanIds.length > 0 ? { memberPlanID: { in: memberPlanIds } } : {};

export const createdWhere = (
  firstDay: Date,
  lastDay: Date,
  memberPlanIds: string[]
): Prisma.SubscriptionWhereInput => ({
  createdAt: withinDays(firstDay, lastDay),
  paidUntil: { not: null },
  replacesSubscriptionID: null,
  ...memberPlanWhere(memberPlanIds),
});

// An upgrade creates a subscription that replaces the old one. The reader is
// not new, so these only count as "replaced".
export const replacedWhere = (
  firstDay: Date,
  lastDay: Date,
  memberPlanIds: string[]
): Prisma.SubscriptionWhereInput => ({
  ...createdWhere(firstDay, lastDay, memberPlanIds),
  replacesSubscriptionID: { not: null },
});

export const deactivatedWhere = (
  firstDay: Date,
  lastDay: Date,
  memberPlanIds: string[]
): Prisma.SubscriptionWhereInput => ({
  deactivation: {
    // Since the subscription is running until end of paidUntil; we need to subtract one day to ensure to count the ones who have been deactivated and paid until is yesterday
    date: withinDays(firstDay, lastDay),
    // An upgrade closes the old subscription with this reason. The
    // reader stays, so it is not a cancellation.
    reason: {
      not: SubscriptionDeactivationReason.userReplacedSubscription,
    },
  },
  paidUntil: { not: null },
  ...memberPlanWhere(memberPlanIds),
});

export const overdueWhere = (
  firstDay: Date,
  lastDay: Date,
  memberPlanIds: string[]
): Prisma.SubscriptionWhereInput => ({
  paidUntil: {
    not: null,
    ...withinDays(subDays(firstDay, 1), subDays(lastDay, 1)),
  },
  deactivation: null,
  ...memberPlanWhere(memberPlanIds),
});

export const renewedWhere = (
  firstDay: Date,
  lastDay: Date,
  memberPlanIds: string[]
) =>
  ({
    paidUntil: { not: null, gte: endOfDay(firstDay) },
    // Ensure that it is not the initial creation
    createdAt: { not: { gte: startOfDay(lastDay) } },
    // Ensure that the new period starts today
    periods: { some: { startsAt: withinDays(firstDay, lastDay) } },
    ...memberPlanWhere(memberPlanIds),
  }) satisfies Prisma.SubscriptionWhereInput;

export const renewalDaysOf = ({
  createdAt,
  paidUntil,
  periods,
}: {
  createdAt: Date;
  paidUntil: Date | null;
  periods: { startsAt: Date }[];
}) =>
  [...new Set(periods.map(({ startsAt }) => startOfDay(startsAt).getTime()))]
    .map(day => new Date(day))
    .filter(
      day => paidUntil !== null && paidUntil >= endOfDay(day) && createdAt < day
    );

export const activeWhere = (
  day: Date,
  memberPlanIds: string[]
): Prisma.SubscriptionWhereInput => ({
  paidUntil: { gte: endOfDay(day) },
  createdAt: { lte: endOfDay(day) },
  ...memberPlanWhere(memberPlanIds),
});

export const runsOutWhere = (
  firstDay: Date,
  lastDay: Date,
  memberPlanIds: string[]
): Prisma.SubscriptionWhereInput => ({
  paidUntil: withinDays(firstDay, lastDay),
  deactivation: null,
  ...memberPlanWhere(memberPlanIds),
});

export const startedPeriods = () =>
  ({
    select: { periods: { where: { startsAt: { lte: new Date() } } } },
  }) satisfies Prisma.SubscriptionCountOutputTypeDefaultArgs;
