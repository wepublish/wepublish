import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { ok } from 'assert';
import {
  AnonymousSubscriber,
  DailySubscriptionStats,
  DashboardSubscription,
  SubscriptionSummary,
  SubscriptionSummaryMemberPlan,
} from './dashboard-subscription.model';
import {
  activeWhere,
  createdWhere,
  deactivatedWhere,
  isFutureDay,
  overdueWhere,
  renewalDaysOf,
  renewedWhere,
  replacedWhere,
  runsOutWhere,
  startedPeriods,
} from './dashboard-subscription.where';
import { assertSummaryRange, monthOf, monthsOf } from '../summary-range';
import {
  differenceInDays,
  endOfDay,
  startOfDay,
  format,
  subDays,
} from 'date-fns';
import NodeCache from 'node-cache';
import { createHash } from 'crypto';
import { deflate, inflate } from 'zlib';
import { promisify } from 'util';
import { gt, splitEvery } from 'ramda';

/**
 * Stats cache configuration and setup
 */
const ONE_MIN_IN_SEC = 60;
const ONE_HOUR_IN_SEC = ONE_MIN_IN_SEC * 60;
const dailyStatsCache = new NodeCache({
  checkperiod: ONE_MIN_IN_SEC,
  deleteOnExpire: true,
  useClones: false,
  maxKeys: -1,
});

const MAX_CACHE_KEYS = 2000;

const deflateAsync = promisify(deflate);
const inflateAsync = promisify(inflate);

async function cacheSet(
  key: string,
  stats: DailySubscriptionStats,
  ttl: number
) {
  const compressed = await deflateAsync(JSON.stringify(stats));

  if (dailyStatsCache.keys().length >= MAX_CACHE_KEYS) {
    const evictCount = Math.ceil(MAX_CACHE_KEYS * 0.1);
    const keysWithTtl = dailyStatsCache
      .keys()
      .map(k => ({ key: k, ttl: dailyStatsCache.getTtl(k) ?? Infinity }))
      .sort((a, b) => a.ttl - b.ttl);

    dailyStatsCache.del(keysWithTtl.slice(0, evictCount).map(e => e.key));
  }

  dailyStatsCache.set(key, compressed, ttl);
}

async function cacheGet(
  key: string
): Promise<DailySubscriptionStats | undefined> {
  const compressed = dailyStatsCache.get<Buffer>(key);
  if (!compressed) return undefined;
  return JSON.parse((await inflateAsync(compressed)).toString());
}

interface Counted {
  _count: number;
}

type MemberPlanCount = Counted & { memberPlanID: string };

const total = (rows: Counted[]) =>
  rows.reduce((sum, { _count }) => sum + _count, 0);

const ratesOf = (renewed: number, lost: number) => {
  const toBeRenewed = renewed + lost;

  if (!toBeRenewed) {
    return { renewalRate: null, cancellationRate: null };
  }

  const cancellationRate = Math.round((lost * 100) / toBeRenewed);

  return { renewalRate: 100 - cancellationRate, cancellationRate };
};

const DAYS_AT_ONCE = 7;
const MONTH_ENDS_AT_ONCE = 4;

const inBatches = async <Item, Result>(
  items: Item[],
  size: number,
  work: (item: Item) => Promise<Result>
) => {
  const results: Result[] = [];

  for (const batch of splitEvery(size, items)) {
    results.push(...(await Promise.all(batch.map(work))));
  }

  return results;
};

const tally = <Row extends Counted, Key>(
  rows: Row[],
  keyOf: (row: Row) => Key
) => {
  const counts = new Map<Key, number>();

  for (const row of rows) {
    const key = keyOf(row);
    counts.set(key, (counts.get(key) ?? 0) + row._count);
  }

  return counts;
};

@Injectable()
export class DashboardSubscriptionService {
  constructor(private prisma: PrismaClient) {}

  async newSubscribers(
    start: Date,
    end: Date
  ): Promise<DashboardSubscription[]> {
    const data = await this.prisma.subscription.findMany({
      where: {
        startsAt: {
          gte: start,
          lt: end,
        },
      },
      orderBy: {
        startsAt: 'desc',
      },
      include: {
        deactivation: true,
        memberPlan: {
          select: {
            name: true,
          },
        },
      },
    });

    return data.map(
      ({
        autoRenew,
        paidUntil,
        monthlyAmount,
        startsAt,
        deactivation,
        paymentPeriodicity,
        memberPlan: { name: memberPlan },
      }) => ({
        startsAt,
        endsAt: deactivation?.date ?? ((autoRenew && paidUntil) || undefined),
        renewsAt: (autoRenew && paidUntil) || undefined,
        monthlyAmount,
        paymentPeriodicity,
        reasonForDeactivation: deactivation?.reason,
        deactivationDate: deactivation?.createdAt,
        memberPlan,
      })
    );
  }

  private activeSubscriptionsWhere(): Prisma.SubscriptionWhereInput {
    return {
      OR: [
        {
          deactivation: null,
          paidUntil: {
            gte: new Date(),
          },
        },
        {
          deactivation: {
            date: {
              gte: new Date(),
            },
          },
        },
      ],
    };
  }

  async activeSubscriberFirstNames(): Promise<AnonymousSubscriber[]> {
    const data = await this.prisma.subscription.findMany({
      where: this.activeSubscriptionsWhere(),
      orderBy: {
        createdAt: 'desc',
      },
      select: {
        createdAt: true,
        user: {
          select: {
            firstName: true,
          },
        },
      },
    });

    return data.map(({ createdAt, user: { firstName } }) => ({
      firstName,
      createdAt,
    }));
  }

  async activeSubscribers(): Promise<DashboardSubscription[]> {
    const data = await this.prisma.subscription.findMany({
      where: this.activeSubscriptionsWhere(),
      orderBy: {
        startsAt: 'desc',
      },
      include: {
        deactivation: true,
        memberPlan: {
          select: {
            name: true,
          },
        },
      },
    });

    return data.map(
      ({
        autoRenew,
        paidUntil,
        monthlyAmount,
        startsAt,
        deactivation,
        paymentPeriodicity,
        memberPlan: { name: memberPlan },
      }) => ({
        startsAt,
        endsAt: deactivation?.date ?? ((autoRenew && paidUntil) || undefined),
        renewsAt: (autoRenew && paidUntil) || undefined,
        monthlyAmount,
        paymentPeriodicity,
        reasonForDeactivation: deactivation?.reason,
        deactivationDate: deactivation?.createdAt,
        memberPlan,
      })
    );
  }

  async renewingSubscribers(
    start: Date,
    end: Date
  ): Promise<DashboardSubscription[]> {
    const data = await this.prisma.subscription.findMany({
      where: {
        paidUntil: {
          gte: start,
          lte: end,
        },
        autoRenew: true,
        deactivation: null,
      },
      orderBy: {
        paidUntil: 'desc',
      },
      include: {
        memberPlan: {
          select: {
            name: true,
          },
        },
      },
    });

    return data.map(
      ({
        monthlyAmount,
        startsAt,
        paidUntil,
        paymentPeriodicity,
        memberPlan: { name: memberPlan },
      }) => {
        ok(paidUntil);

        return {
          startsAt,
          renewsAt: paidUntil,
          monthlyAmount,
          paymentPeriodicity,
          memberPlan,
        };
      }
    );
  }

  async newDeactivations(
    start: Date,
    end: Date
  ): Promise<DashboardSubscription[]> {
    const data = await this.prisma.subscription.findMany({
      where: {
        deactivation: {
          createdAt: {
            gte: start,
            lte: end,
          },
        },
      },
      orderBy: {
        deactivation: {
          createdAt: 'desc',
        },
      },
      include: {
        deactivation: true,
        memberPlan: {
          select: {
            name: true,
          },
        },
      },
    });

    return data.map(
      ({
        memberPlan: { name: memberPlan },
        monthlyAmount,
        deactivation,
        startsAt,
        paymentPeriodicity,
      }) => {
        ok(deactivation);

        return {
          startsAt,
          endsAt: deactivation.date,
          reasonForDeactivation: deactivation.reason,
          deactivationDate: deactivation.createdAt,
          paymentPeriodicity,
          monthlyAmount,
          memberPlan,
        };
      }
    );
  }

  private async getDailyCreatedSubscriptions(
    date: Date,
    memberPlanIds: string[] = []
  ) {
    return this.getDailySubscriptions(
      date,
      createdWhere(date, date, memberPlanIds)
    );
  }

  private async getDailyReplacedSubscriptions(
    date: Date,
    memberPlanIds: string[] = []
  ) {
    return this.getDailySubscriptions(
      date,
      replacedWhere(date, date, memberPlanIds)
    );
  }

  private async getDailyDeactivatedSubscriptions(
    date: Date,
    memberPlanIds: string[] = []
  ) {
    return this.getDailySubscriptions(
      date,
      deactivatedWhere(date, date, memberPlanIds)
    );
  }

  private async getDailyOverdueSubscriptions(
    date: Date,
    memberPlanIds: string[] = []
  ) {
    return this.getDailySubscriptions(
      date,
      overdueWhere(date, date, memberPlanIds)
    );
  }

  private async getDailyRenewedSubscriptions(
    date: Date,
    memberPlanIds: string[] = []
  ) {
    return this.getDailySubscriptions(
      date,
      renewedWhere(date, date, memberPlanIds)
    );
  }

  private async getDailySubscriptions(
    date: Date,
    where: Prisma.SubscriptionWhereInput
  ) {
    if (isFutureDay(date)) {
      return [];
    }

    return this.prisma.subscription.findMany({
      select: {
        id: true,
        user: {
          select: {
            id: true,
            firstName: true,
            name: true,
            email: true,
          },
        },
      },
      where,
    });
  }

  private async getDailyTotalActiveSubscriptionCount(
    date: Date,
    memberPlanIds: string[] = []
  ) {
    return this.prisma.subscription.count({
      where: activeWhere(date, memberPlanIds),
    });
  }

  private async getDailyPredictedSubscriptionRenewals(
    date: Date,
    memberPlanIds: string[] = []
  ) {
    if (date < new Date()) {
      return [];
    }

    const start = startOfDay(date);
    const end = endOfDay(date);

    let memberPlanFilter: Prisma.SubscriptionWhereInput = {};
    if (memberPlanIds.length > 0) {
      memberPlanFilter = {
        memberPlanID: {
          in: memberPlanIds,
        },
      };
    }

    return await this.prisma.subscription.findMany({
      select: {
        id: true,
        user: {
          select: {
            id: true,
            firstName: true,
            name: true,
            email: true,
          },
        },
        _count: startedPeriods(),
      },
      where: {
        paidUntil: {
          gte: start,
          lte: end,
        },
        autoRenew: true,
        deactivation: null,
        ...memberPlanFilter,
      },
    });
  }

  private async getDailySummarizedPredictedSubscriptionRenewals(
    date: Date,
    memberPlanIds: string[] = [],
    fromDate: Date
  ) {
    if (date < new Date()) {
      return [];
    }

    if (fromDate < new Date()) {
      fromDate = new Date();
    }

    const start = startOfDay(fromDate);
    const end = endOfDay(date);

    let memberPlanFilter: Prisma.SubscriptionWhereInput = {};
    if (memberPlanIds.length > 0) {
      memberPlanFilter = {
        memberPlanID: {
          in: memberPlanIds,
        },
      };
    }

    return await this.prisma.subscription.findMany({
      select: {
        id: true,
        _count: startedPeriods(),
      },
      where: {
        paidUntil: {
          gte: start,
          lte: end,
        },
        autoRenew: true,
        deactivation: null,
        ...memberPlanFilter,
      },
    });
  }

  private async getDailyEndingSubscriptions(
    date: Date,
    memberPlanIds: string[] = []
  ) {
    if (date < new Date()) {
      return [];
    }

    const start = startOfDay(date);
    const end = endOfDay(date);
    let memberPlanFilter: Prisma.SubscriptionWhereInput = {};
    if (memberPlanIds.length > 0) {
      memberPlanFilter = {
        memberPlanID: {
          in: memberPlanIds,
        },
      };
    }

    return this.prisma.subscription.findMany({
      select: {
        id: true,
        user: {
          select: {
            id: true,
            firstName: true,
            name: true,
            email: true,
          },
        },
      },
      where: {
        deactivation: null,
        autoRenew: false,
        paidUntil: {
          gte: start,
          lte: end,
        },
        ...memberPlanFilter,
      },
    });
  }

  private getCacheTTLByDate(date: Date) {
    const now = new Date();
    const daysBetween = differenceInDays(now, date);

    // 14 Tage max cache duration 14 * 24h
    const cappedDays = Math.min(daysBetween, 336);

    // +1 to ensure its never 0 this means cache for ever
    // First day is cached for 1 sec (min) every day (live); In the past every day is cached for 60 min longer than the previous limited by 14 days
    // eg. 3 day in the past (3 * 3600) + 1 sec
    return cappedDays * ONE_HOUR_IN_SEC + 1;
  }

  async generateDailyData(
    current: Date,
    sortedPlanIds: string[],
    fromDate: Date
  ): Promise<DailySubscriptionStats> {
    const [
      totalActiveSubscriptionCount,
      createdSubscriptions,
      replacedSubscriptions,
      renewedSubscriptions,
      deactivatedSubscriptions,
      dailyOverdueSubscriptions,
      dailySummarizedPredictedSubscriptionRenewals,
      dailyPredictedSubscriptionRenewals,
      dailyEndingSubscriptions,
    ] = await Promise.all([
      this.getDailyTotalActiveSubscriptionCount(current, sortedPlanIds),
      this.getDailyCreatedSubscriptions(current, sortedPlanIds),
      this.getDailyReplacedSubscriptions(current, sortedPlanIds),
      this.getDailyRenewedSubscriptions(current, sortedPlanIds),
      this.getDailyDeactivatedSubscriptions(current, sortedPlanIds),
      this.getDailyOverdueSubscriptions(current, sortedPlanIds),
      this.getDailySummarizedPredictedSubscriptionRenewals(
        current,
        sortedPlanIds,
        fromDate
      ),
      this.getDailyPredictedSubscriptionRenewals(current, sortedPlanIds),
      this.getDailyEndingSubscriptions(current, sortedPlanIds),
    ]);

    const summarizedHighProbabilityRenewals =
      dailySummarizedPredictedSubscriptionRenewals.filter(subscription =>
        gt(subscription._count.periods, 1)
      );

    const summarizedLowProbabilityRenewals =
      dailySummarizedPredictedSubscriptionRenewals.filter(
        subscription => !gt(subscription._count.periods, 1)
      );

    const highProbabilityRenewals = dailyPredictedSubscriptionRenewals.filter(
      subscription => gt(subscription._count.periods, 1)
    );

    const lowProbabilityRenewals = dailyPredictedSubscriptionRenewals.filter(
      subscription => !gt(subscription._count.periods, 1)
    );

    return {
      date: format(current, 'yyyy-MM-dd'),
      totalActiveSubscriptionCount,
      createdSubscriptionCount: createdSubscriptions.length,
      createdSubscriptionUsers: createdSubscriptions.map(
        createdSubscription => {
          const user =
            createdSubscription.user as typeof createdSubscription.user & {
              subscriptionID: string;
            };
          user.subscriptionID = createdSubscription.id;
          return user;
        }
      ),
      overdueSubscriptionCount: dailyOverdueSubscriptions.length,
      overdueSubscriptionUsers: dailyOverdueSubscriptions.map(
        createdSubscription => {
          const user =
            createdSubscription.user as typeof createdSubscription.user & {
              subscriptionID: string;
            };
          user.subscriptionID = createdSubscription.id;
          return user;
        }
      ),

      replacedSubscriptionCount: replacedSubscriptions.length,
      replacedSubscriptionUsers: replacedSubscriptions.map(
        replacedSubscription => {
          const user =
            replacedSubscription.user as typeof replacedSubscription.user & {
              subscriptionID: string;
            };
          user.subscriptionID = replacedSubscription.id;
          return user;
        }
      ),

      renewedSubscriptionCount: renewedSubscriptions.length,
      renewedSubscriptionUsers: renewedSubscriptions.map(
        renewedSubscription => {
          const user =
            renewedSubscription.user as typeof renewedSubscription.user & {
              subscriptionID: string;
            };
          user.subscriptionID = renewedSubscription.id;
          return user;
        }
      ),

      deactivatedSubscriptionCount: deactivatedSubscriptions.length,
      deactivatedSubscriptionUsers: deactivatedSubscriptions.map(
        deactivatedSubscription => {
          const user =
            deactivatedSubscription.user as typeof deactivatedSubscription.user & {
              subscriptionID: string;
            };
          user.subscriptionID = deactivatedSubscription.id;
          return user;
        }
      ),

      predictedSubscriptionRenewalCount: {
        high: summarizedHighProbabilityRenewals.length,
        low: summarizedLowProbabilityRenewals.length,
        total: dailySummarizedPredictedSubscriptionRenewals.length,
        perDayHighProbability: highProbabilityRenewals.length,
        perDayLowProbability: lowProbabilityRenewals.length,
      },
      predictedSubscriptionRenewalUsersHighProbability:
        highProbabilityRenewals.map(predictedSubscription => {
          const user =
            predictedSubscription.user as typeof predictedSubscription.user & {
              subscriptionID: string;
            };
          user.subscriptionID = predictedSubscription.id;
          return user;
        }),
      predictedSubscriptionRenewalUsersLowProbability:
        lowProbabilityRenewals.map(predictedSubscription => {
          const user =
            predictedSubscription.user as typeof predictedSubscription.user & {
              subscriptionID: string;
            };
          user.subscriptionID = predictedSubscription.id;
          return user;
        }),

      endingSubscriptionCount: dailyEndingSubscriptions.length,
      endingSubscriptionUsers: dailyEndingSubscriptions.map(
        endingSubscription => {
          const user =
            endingSubscription.user as typeof endingSubscription.user & {
              subscriptionID: string;
            };
          user.subscriptionID = endingSubscription.id;
          return user;
        }
      ),
    };
  }

  private async assertMemberPlansExist(memberPlanIds: string[]) {
    const memberPlans = await this.prisma.memberPlan.findMany({
      where: {
        id: {
          in: memberPlanIds,
        },
      },
    });

    if (memberPlans.length !== memberPlanIds.length) {
      throw new NotFoundException(`Selected member plan not found!`);
    }
  }

  private daysOf(start: Date, end: Date): Date[] {
    end = endOfDay(end);

    // Ensure start is not after end
    if (end < start) {
      end = start;
    }

    const days: Date[] = [];
    const temp = endOfDay(start);
    while (temp <= end) {
      days.push(new Date(temp)); // clone to avoid mutation
      temp.setDate(temp.getDate() + 1);
    }

    return days;
  }

  async dailySubscriptionStats(
    start: Date,
    end: Date,
    memberPlanIds: string[]
  ): Promise<DailySubscriptionStats[]> {
    assertSummaryRange(start, end);

    const sortedPlanIds = memberPlanIds.sort();

    await this.assertMemberPlansExist(sortedPlanIds);

    return inBatches(this.daysOf(start, end), DAYS_AT_ONCE, async date => {
      const cacheKey = createHash('sha256')
        .update(`${date.toISOString()}-${JSON.stringify(sortedPlanIds)}`)
        .digest('hex');

      const cached = await cacheGet(cacheKey);
      if (cached) {
        return cached;
      }

      const stats = await this.generateDailyData(date, sortedPlanIds, start);
      await cacheSet(cacheKey, stats, this.getCacheTTLByDate(date));
      return stats;
    });
  }

  async subscriptionSummary(
    start: Date,
    end: Date,
    memberPlanIds: string[]
  ): Promise<SubscriptionSummary> {
    assertSummaryRange(start, end);
    await this.assertMemberPlansExist(memberPlanIds);

    const days = this.daysOf(start, end);
    const firstDay = startOfDay(start);
    const dayBefore = endOfDay(subDays(start, 1));
    const lastDay = days.at(-1) ?? dayBefore;
    const months = monthsOf(firstDay, lastDay);

    const [
      events,
      activeAtStart,
      activePlans,
      activeAtMonthEnds,
      upcoming,
      upcomingDeactivations,
    ] = await Promise.all([
      this.subscriptionEvents(
        days.filter(day => !isFutureDay(day)),
        memberPlanIds
      ),
      this.getDailyTotalActiveSubscriptionCount(dayBefore, memberPlanIds),
      this.prisma.subscription.groupBy({
        by: ['memberPlanID'],
        where: activeWhere(lastDay, memberPlanIds),
        _count: true,
      }),
      inBatches(months.slice(0, -1), MONTH_ENDS_AT_ONCE, month =>
        this.getDailyTotalActiveSubscriptionCount(month.end, memberPlanIds)
      ),
      this.upcomingEnds(firstDay, lastDay, memberPlanIds),
      this.upcomingDeactivations(days.filter(isFutureDay), memberPlanIds),
    ]);

    const activeAtEnd = total(activePlans);
    const activeByMonth = [...activeAtMonthEnds, activeAtEnd];
    const createdByMonth = tally(events.created, row => monthOf(row.createdAt));
    const replacedByMonth = tally(events.replaced, row =>
      monthOf(row.createdAt)
    );
    const renewedByMonth = tally(events.renewed, row => monthOf(row.day));
    const deactivatedByMonth = tally(events.deactivated, row =>
      monthOf(row.date)
    );

    return {
      start: firstDay,
      end: lastDay,
      activeAtStart,
      activeAtEnd,
      created: total(events.created),
      replaced: total(events.replaced),
      renewed: total(events.renewed),
      deactivated: total(events.deactivated),
      overdue: events.overdue,
      ...ratesOf(
        total(events.renewed) + total(events.replaced),
        total(events.deactivated) + events.overdue
      ),
      ...upcoming,
      upcomingDeactivations,
      byMemberPlan: await this.summarizeMemberPlans(
        activePlans,
        events.created,
        events.deactivatedPlans
      ),
      byMonth: months.map(({ month }, index) => ({
        month,
        activeAtEnd: activeByMonth[index],
        created: createdByMonth.get(month) ?? 0,
        replaced: replacedByMonth.get(month) ?? 0,
        renewed: renewedByMonth.get(month) ?? 0,
        deactivated: deactivatedByMonth.get(month) ?? 0,
      })),
      deactivationReasons: [
        ...tally(events.deactivated, ({ reason }) => reason),
      ]
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
    };
  }

  private async upcomingEnds(
    firstDay: Date,
    lastDay: Date,
    memberPlanIds: string[]
  ) {
    const now = new Date();

    if (lastDay < now) {
      return { upcomingFirstRenewals: 0, upcomingRepeatRenewals: 0, ending: 0 };
    }

    const runsOut = runsOutWhere(
      firstDay < now ? now : firstDay,
      lastDay,
      memberPlanIds
    );
    const [renewals, ending] = await Promise.all([
      this.prisma.subscription.findMany({
        where: { ...runsOut, autoRenew: true },
        select: { _count: startedPeriods() },
      }),
      this.prisma.subscription.count({
        where: { ...runsOut, autoRenew: false },
      }),
    ]);
    const repeated = renewals.filter(({ _count }) => _count.periods > 1).length;

    return {
      upcomingFirstRenewals: renewals.length - repeated,
      upcomingRepeatRenewals: repeated,
      ending,
    };
  }

  private async upcomingDeactivations(days: Date[], memberPlanIds: string[]) {
    const firstDay = days.at(0);
    const lastDay = days.at(-1);

    if (!firstDay || !lastDay) {
      return 0;
    }

    return this.prisma.subscription.count({
      where: deactivatedWhere(firstDay, lastDay, memberPlanIds),
    });
  }

  private async subscriptionEvents(days: Date[], memberPlanIds: string[]) {
    const firstDay = days.at(0);
    const lastDay = days.at(-1);

    if (!firstDay || !lastDay) {
      return {
        created: [],
        replaced: [],
        renewed: [],
        deactivated: [],
        deactivatedPlans: [],
        overdue: 0,
      };
    }

    const renewals = renewedWhere(firstDay, lastDay, memberPlanIds);
    const deactivations = deactivatedWhere(firstDay, lastDay, memberPlanIds);

    const [
      created,
      replaced,
      renewedSubscriptions,
      deactivated,
      deactivatedPlans,
      overdue,
    ] = await Promise.all([
      this.prisma.subscription.groupBy({
        by: ['memberPlanID', 'createdAt'],
        where: createdWhere(firstDay, lastDay, memberPlanIds),
        _count: true,
      }),
      this.prisma.subscription.groupBy({
        by: ['createdAt'],
        where: replacedWhere(firstDay, lastDay, memberPlanIds),
        _count: true,
      }),
      this.prisma.subscription.findMany({
        where: renewals,
        select: {
          createdAt: true,
          paidUntil: true,
          periods: {
            where: renewals.periods.some,
            select: { startsAt: true },
          },
        },
      }),
      this.prisma.subscriptionDeactivation.groupBy({
        by: ['date', 'reason'],
        where: { subscription: deactivations },
        _count: true,
      }),
      this.prisma.subscription.groupBy({
        by: ['memberPlanID'],
        where: deactivations,
        _count: true,
      }),
      this.prisma.subscription.count({
        where: overdueWhere(firstDay, lastDay, memberPlanIds),
      }),
    ]);

    return {
      created,
      replaced,
      renewed: renewedSubscriptions
        .flatMap(renewalDaysOf)
        .map(day => ({ day, _count: 1 })),
      deactivated,
      deactivatedPlans,
      overdue,
    };
  }

  private async summarizeMemberPlans(
    active: MemberPlanCount[],
    created: MemberPlanCount[],
    deactivated: MemberPlanCount[]
  ): Promise<SubscriptionSummaryMemberPlan[]> {
    const planOf = ({ memberPlanID }: MemberPlanCount) => memberPlanID;
    const activeByPlan = tally(active, planOf);
    const createdByPlan = tally(created, planOf);
    const deactivatedByPlan = tally(deactivated, planOf);

    const memberPlans = await this.prisma.memberPlan.findMany({
      where: {
        id: {
          in: [
            ...new Set([
              ...activeByPlan.keys(),
              ...createdByPlan.keys(),
              ...deactivatedByPlan.keys(),
            ]),
          ],
        },
      },
      select: { id: true, name: true },
    });

    return memberPlans
      .map(({ id, name }) => ({
        memberPlanId: id,
        memberPlan: name,
        activeAtEnd: activeByPlan.get(id) ?? 0,
        created: createdByPlan.get(id) ?? 0,
        deactivated: deactivatedByPlan.get(id) ?? 0,
      }))
      .sort(
        (a, b) =>
          b.activeAtEnd - a.activeAtEnd ||
          a.memberPlan.localeCompare(b.memberPlan)
      );
  }
}
