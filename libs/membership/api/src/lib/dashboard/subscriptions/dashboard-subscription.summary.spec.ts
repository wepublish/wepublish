import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { PrismaModule } from '@wepublish/nest-modules';
import { eachDayOfInterval, endOfDay } from 'date-fns';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { groupRows, matches, Row } from '../../testing/memory-query';
import { DashboardSubscriptionService } from './dashboard-subscription.service';

const NOW = new Date('2023-03-15T12:00:00.000Z');

const memberPlans = [
  { id: 'plan-a', name: 'Abo A' },
  { id: 'plan-b', name: 'Abo B' },
  { id: 'plan-quiet', name: 'Abo Quiet' },
];

const subscription = (
  id: string,
  memberPlanID: string,
  createdAt: string,
  paidUntil: string | null,
  {
    autoRenew = true,
    replaces = null,
    deactivated,
    periods = [],
  }: {
    autoRenew?: boolean;
    replaces?: string | null;
    deactivated?: [date: string, reason: string];
    periods?: string[];
  } = {}
): Row => ({
  id,
  memberPlanID,
  createdAt: new Date(createdAt),
  startsAt: new Date(createdAt),
  paidUntil: paidUntil ? new Date(paidUntil) : null,
  autoRenew,
  replacesSubscriptionID: replaces,
  deactivation:
    deactivated ?
      { date: new Date(deactivated[0]), reason: deactivated[1] }
    : null,
  periods: periods.map(startsAt => ({ startsAt: new Date(startsAt) })),
  user: { id: `user-of-${id}`, firstName: null, name: id, email: id },
});

const subscriptions = [
  subscription(
    'created-in-the-first-moment',
    'plan-b',
    '2023-01-10T00:00:00.000Z',
    '2024-01-10T00:00:00.000Z',
    { periods: ['2023-01-10T00:00:00.000Z'] }
  ),
  subscription(
    'created-in-the-last-moment',
    'plan-b',
    '2023-03-10T23:59:59.999Z',
    '2024-03-10T00:00:00.000Z'
  ),
  subscription(
    'created-before-and-overdue-in-february',
    'plan-a',
    '2023-01-09T23:59:59.999Z',
    '2023-02-08T12:00:00.000Z'
  ),
  subscription('never-paid', 'plan-a', '2023-02-01T10:00:00.000Z', null),
  subscription(
    'upgrade',
    'plan-b',
    '2023-02-05T10:00:00.000Z',
    '2024-02-05T00:00:00.000Z',
    { replaces: 'upgraded' }
  ),
  subscription(
    'upgraded',
    'plan-a',
    '2022-06-01T10:00:00.000Z',
    '2023-06-01T00:00:00.000Z',
    {
      deactivated: ['2023-02-05T10:00:00.000Z', 'userReplacedSubscription'],
    }
  ),
  subscription(
    'cancelled-in-february',
    'plan-a',
    '2022-02-20T10:00:00.000Z',
    '2023-02-20T00:00:00.000Z',
    { deactivated: ['2023-02-20T10:00:00.000Z', 'userSelfDeactivated'] }
  ),
  subscription(
    'not-paid-in-march',
    'plan-b',
    '2022-03-01T10:00:00.000Z',
    '2023-03-01T00:00:00.000Z',
    { deactivated: ['2023-03-05T10:00:00.000Z', 'invoiceNotPaid'] }
  ),
  subscription(
    'cancelled-in-the-last-moment-of-january',
    'plan-b',
    '2022-01-31T10:00:00.000Z',
    '2023-01-31T12:00:00.000Z',
    { deactivated: ['2023-01-31T23:59:59.999Z', 'userSelfDeactivated'] }
  ),
  subscription(
    'never-paid-and-cancelled',
    'plan-a',
    '2022-12-31T10:00:00.000Z',
    null,
    { deactivated: ['2023-02-01T10:00:00.000Z', 'invoiceNotPaid'] }
  ),
  subscription(
    'renewed-every-month',
    'plan-a',
    '2022-12-15T10:00:00.000Z',
    '2023-04-15T00:00:00.000Z',
    {
      periods: [
        '2022-12-15T00:00:00.000Z',
        '2023-01-15T00:00:00.000Z',
        '2023-02-15T00:00:00.000Z',
        '2023-03-15T00:00:00.000Z',
        '2023-04-15T00:00:00.000Z',
      ],
    }
  ),
  subscription(
    'two-periods-on-one-day',
    'plan-b',
    '2022-02-10T10:00:00.000Z',
    '2024-02-10T00:00:00.000Z',
    {
      periods: ['2023-02-10T08:00:00.000Z', '2023-02-10T09:00:00.000Z'],
    }
  ),
  subscription(
    'renewal-not-paid',
    'plan-a',
    '2022-03-01T10:00:00.000Z',
    '2023-03-01T00:00:00.000Z',
    { periods: ['2023-03-01T00:00:00.000Z'] }
  ),
  subscription(
    'long-gone',
    'plan-quiet',
    '2022-01-01T10:00:00.000Z',
    '2022-06-01T00:00:00.000Z',
    { deactivated: ['2022-06-01T10:00:00.000Z', 'userSelfDeactivated'] }
  ),
  subscription(
    'overdue-on-the-first-day',
    'plan-a',
    '2022-01-09T10:00:00.000Z',
    '2023-01-09T00:00:00.000Z'
  ),
  subscription(
    'overdue-on-the-day-after',
    'plan-b',
    '2022-03-10T10:00:00.000Z',
    '2023-03-10T12:00:00.000Z'
  ),
  subscription(
    'cancelled-in-the-future',
    'plan-a',
    '2022-04-01T10:00:00.000Z',
    '2023-04-01T12:00:00.000Z',
    { deactivated: ['2023-04-01T12:00:00.000Z', 'chargeback'] }
  ),
  subscription(
    'renews-for-the-first-time',
    'plan-b',
    '2022-05-01T10:00:00.000Z',
    '2023-05-01T00:00:00.000Z',
    { periods: ['2022-05-01T00:00:00.000Z', '2023-05-02T00:00:00.000Z'] }
  ),
  subscription(
    'ends-without-renewal',
    'plan-b',
    '2022-05-02T10:00:00.000Z',
    '2023-05-02T00:00:00.000Z',
    { autoRenew: false, periods: ['2022-05-02T00:00:00.000Z'] }
  ),
  subscription(
    'created-later-today',
    'plan-a',
    '2023-03-15T20:00:00.000Z',
    '2024-03-15T00:00:00.000Z'
  ),
];

describe('DashboardSubscriptionService.subscriptionSummary', () => {
  let service: DashboardSubscriptionService;
  let queries: ReturnType<typeof vi.spyOn>[];

  beforeAll(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [DashboardSubscriptionService],
    }).compile();

    const prisma = module.get<PrismaClient>(PrismaClient);
    service = module.get(DashboardSubscriptionService);

    const answer = (
      table: object,
      method: string,
      implementation: (args: any) => unknown
    ) =>
      vi
        .spyOn(table as any, method)
        .mockImplementation((async (args: any) => implementation(args)) as any);

    queries = [
      answer(prisma.subscription, 'findMany', ({ where, select }) =>
        subscriptions
          .filter(row => matches(row, where))
          .map(row => ({
            ...row,
            user: { ...row['user'] },
            periods: row['periods'].filter((period: Row) =>
              matches(period, select?.periods?.where)
            ),
            _count: {
              periods: row['periods'].filter((period: Row) =>
                matches(period, select?._count?.select?.periods?.where)
              ).length,
            },
          }))
      ),
      answer(
        prisma.subscription,
        'count',
        ({ where }) => subscriptions.filter(row => matches(row, where)).length
      ),
      answer(prisma.subscription, 'groupBy', args =>
        groupRows(subscriptions, args)
      ),
      answer(prisma.subscriptionDeactivation, 'groupBy', args =>
        groupRows(
          subscriptions
            .filter(row => row['deactivation'])
            .map(row => ({ ...row['deactivation'], subscription: row })),
          args
        )
      ),
      answer(prisma.memberPlan, 'findMany', ({ where }) =>
        memberPlans.filter(row => matches(row, where))
      ),
    ];
  });

  const start = new Date('2023-01-10T08:00:00.000Z');
  const end = new Date('2023-03-10T09:00:00.000Z');

  test('sums up the range', async () => {
    await expect(service.subscriptionSummary(start, end, [])).resolves.toEqual({
      start: new Date('2023-01-10T00:00:00.000Z'),
      end: new Date('2023-03-10T23:59:59.999Z'),
      activeAtStart: 12,
      activeAtEnd: 9,
      created: 2,
      replaced: 1,
      renewed: 3,
      deactivated: 3,
      overdue: 3,
      renewalRate: 40,
      cancellationRate: 60,
      upcomingFirstRenewals: 0,
      upcomingRepeatRenewals: 0,
      ending: 0,
      upcomingDeactivations: 0,
      byMemberPlan: [
        {
          memberPlanId: 'plan-b',
          memberPlan: 'Abo B',
          activeAtEnd: 6,
          created: 2,
          deactivated: 2,
        },
        {
          memberPlanId: 'plan-a',
          memberPlan: 'Abo A',
          activeAtEnd: 3,
          created: 0,
          deactivated: 1,
        },
      ],
      byMonth: [
        {
          month: '2023-01',
          activeAtEnd: 12,
          created: 1,
          replaced: 0,
          renewed: 1,
          deactivated: 1,
        },
        {
          month: '2023-02',
          activeAtEnd: 11,
          created: 0,
          replaced: 1,
          renewed: 2,
          deactivated: 1,
        },
        {
          month: '2023-03',
          activeAtEnd: 9,
          created: 1,
          replaced: 0,
          renewed: 0,
          deactivated: 1,
        },
      ],
      deactivationReasons: [
        { reason: 'userSelfDeactivated', count: 2 },
        { reason: 'invoiceNotPaid', count: 1 },
      ],
    });
  });

  test.each([
    ['a past range', start, end, []],
    ['one member plan', start, end, ['plan-a']],
    ['several member plans', start, end, ['plan-quiet', 'plan-b']],
    ['a single day', start, start, []],
    ['a range that ends today', start, NOW, []],
    ['a range that ends in the future', start, new Date('2023-05-20'), []],
    [
      'a range in the future',
      new Date('2023-04-01'),
      new Date('2023-05-20'),
      [],
    ],
  ])(
    'adds up to the daily stats for %s',
    async (_, from, to, memberPlanIds) => {
      const daily = await service.dailySubscriptionStats(
        from,
        to,
        memberPlanIds
      );
      const summary = await service.subscriptionSummary(
        from,
        to,
        memberPlanIds
      );

      const sumOf = (days: typeof daily) => ({
        activeAtEnd: days[days.length - 1].totalActiveSubscriptionCount,
        created: days.reduce(
          (sum, day) => sum + day.createdSubscriptionCount,
          0
        ),
        replaced: days.reduce(
          (sum, day) => sum + day.replacedSubscriptionCount,
          0
        ),
        renewed: days.reduce(
          (sum, day) => sum + day.renewedSubscriptionCount,
          0
        ),
        deactivated: days.reduce(
          (sum, day) => sum + day.deactivatedSubscriptionCount,
          0
        ),
      });
      const months = [...new Set(daily.map(({ date }) => date.slice(0, 7)))];

      expect(summary).toMatchObject({
        ...sumOf(daily),
        overdue: daily.reduce(
          (sum, day) => sum + day.overdueSubscriptionCount,
          0
        ),
        upcomingFirstRenewals: daily.reduce(
          (sum, day) =>
            sum + day.predictedSubscriptionRenewalCount.perDayLowProbability,
          0
        ),
        upcomingRepeatRenewals: daily.reduce(
          (sum, day) =>
            sum + day.predictedSubscriptionRenewalCount.perDayHighProbability,
          0
        ),
        ending: daily.reduce(
          (sum, day) => sum + day.endingSubscriptionCount,
          0
        ),
      });
      expect(summary.byMonth).toEqual(
        months.map(month => ({
          month,
          ...sumOf(daily.filter(({ date }) => date.startsWith(month))),
        }))
      );
    }
  );

  test('counts what happens later today, but nothing after today', async () => {
    const summary = await service.subscriptionSummary(
      new Date('2023-03-15'),
      new Date('2023-05-20'),
      []
    );

    expect(summary).toMatchObject({
      end: new Date('2023-05-20T23:59:59.999Z'),
      created: 1,
      renewed: 1,
      deactivated: 0,
      overdue: 0,
      deactivationReasons: [],
    });
  });

  test('says what renews and what ends from today on', async () => {
    await expect(
      service.subscriptionSummary(start, new Date('2023-05-20'), [])
    ).resolves.toMatchObject({
      upcomingFirstRenewals: 1,
      upcomingRepeatRenewals: 1,
      ending: 1,
    });
  });

  test('counts a renewal as the first one while the next period has not started yet', async () => {
    const day = new Date('2023-05-01T12:00:00.000Z');
    const [daily] = await service.dailySubscriptionStats(day, day, []);

    expect(daily.predictedSubscriptionRenewalCount).toMatchObject({
      perDayLowProbability: 1,
      perDayHighProbability: 0,
    });
    await expect(
      service.subscriptionSummary(day, day, [])
    ).resolves.toMatchObject({
      upcomingFirstRenewals: 1,
      upcomingRepeatRenewals: 0,
    });
  });

  test('counts a deactivation after today as upcoming, not as deactivated', async () => {
    await expect(
      service.subscriptionSummary(start, new Date('2023-05-20'), [])
    ).resolves.toMatchObject({ deactivated: 3, upcomingDeactivations: 1 });
    await expect(
      service.subscriptionSummary(
        new Date('2023-04-01'),
        new Date('2023-05-20'),
        []
      )
    ).resolves.toMatchObject({ deactivated: 0, upcomingDeactivations: 1 });
    await expect(
      service.subscriptionSummary(start, new Date('2023-03-31'), [])
    ).resolves.toMatchObject({ upcomingDeactivations: 0 });
  });

  test('has no rates where nothing was to be renewed', async () => {
    await expect(
      service.subscriptionSummary(
        new Date('2023-04-01'),
        new Date('2023-05-20'),
        []
      )
    ).resolves.toMatchObject({ renewalRate: null, cancellationRate: null });
  });

  test('is empty when the end is before the start, like the daily stats', async () => {
    const before = new Date('2023-01-05T08:00:00.000Z');

    await expect(
      service.dailySubscriptionStats(start, before, [])
    ).resolves.toEqual([]);

    await expect(
      service.subscriptionSummary(start, before, [])
    ).resolves.toMatchObject({
      start: new Date('2023-01-10T00:00:00.000Z'),
      end: new Date('2023-01-09T23:59:59.999Z'),
      activeAtStart: 12,
      activeAtEnd: 12,
      created: 0,
      replaced: 0,
      renewed: 0,
      deactivated: 0,
      overdue: 0,
      byMonth: [],
      deactivationReasons: [],
    });
  });

  test('refuses a member plan that does not exist, like the daily stats', async () => {
    const unknown = ['plan-a', 'plan-unknown'];

    await expect(
      service.dailySubscriptionStats(start, end, unknown)
    ).rejects.toThrow(new NotFoundException('Selected member plan not found!'));
    await expect(
      service.subscriptionSummary(start, end, unknown)
    ).rejects.toThrow(new NotFoundException('Selected member plan not found!'));
  });

  test('refuses more than 36 months before it asks the database', async () => {
    await expect(
      service.subscriptionSummary(new Date('1900-01-01'), end, [])
    ).rejects.toThrow(BadRequestException);

    queries.forEach(query => expect(query).not.toHaveBeenCalled());
  });

  test('asks the database per month, not per day', async () => {
    await service.subscriptionSummary(
      new Date('2022-01-01'),
      new Date('2022-12-31'),
      []
    );

    const asked = queries.reduce(
      (sum, query) => sum + query.mock.calls.length,
      0
    );

    expect(asked).toBeLessThanOrEqual(12 + 10);
  });

  test('reads no personal data', async () => {
    await service.subscriptionSummary(start, end, []);

    const [findMany] = queries;

    expect(findMany.mock.calls.length).toBeGreaterThan(0);
    findMany.mock.calls.forEach(([args]: any) => {
      expect(args.select).toBeDefined();
      expect(args.select).not.toHaveProperty('user');
    });
  });

  describe('load on the database', () => {
    const countQueriesAtOnce = () => {
      let running = 0;
      let peak = 0;

      queries.forEach(query => {
        const answer = query.getMockImplementation();

        query.mockImplementation(async (args: unknown) => {
          running++;
          peak = Math.max(peak, running);
          await nextTurn();
          running--;
          return answer?.(args);
        });
      });

      return () => peak;
    };

    test('asks for the daily stats of a year with at most 63 queries at once', async () => {
      const peak = countQueriesAtOnce();

      const days = await service.dailySubscriptionStats(
        new Date('2022-01-01'),
        new Date('2022-12-31'),
        []
      );

      expect(days).toHaveLength(365);
      expect(peak()).toBeGreaterThan(1);
      expect(peak()).toBeLessThanOrEqual(63);
    });

    test('asks for a summary of 36 months with at most 12 queries at once', async () => {
      const peak = countQueriesAtOnce();

      const summary = await service.subscriptionSummary(
        new Date('2017-01-01'),
        new Date('2019-12-31'),
        []
      );

      expect(summary.byMonth).toHaveLength(36);
      expect(peak()).toBeLessThanOrEqual(12);
    });

    test('refuses daily stats over more than 36 months before it asks the database', async () => {
      await expect(
        service.dailySubscriptionStats(
          new Date('2014-01-01'),
          new Date('2017-01-02'),
          []
        )
      ).rejects.toThrow(
        new BadRequestException(
          'The range from start to end is longer than 36 months. Choose a shorter range, or split it into several calls.'
        )
      );

      queries.forEach(query => expect(query).not.toHaveBeenCalled());
    });

    test('accepts daily stats over exactly 36 months', async () => {
      vi.spyOn(service, 'generateDailyData').mockImplementation(
        async day => ({ date: day.toISOString() }) as never
      );

      const days = await service.dailySubscriptionStats(
        new Date('2010-01-01'),
        new Date('2013-01-01'),
        []
      );

      expect(days).toHaveLength(1097);
      expect(days.at(-1)).toEqual({ date: '2013-01-01T23:59:59.999Z' });
    });

    test('returns every day as if it had been asked on its own', async () => {
      const from = new Date('2023-02-20T08:00:00.000Z');
      const to = new Date('2023-04-10T08:00:00.000Z');
      const memberPlanIds = ['plan-a', 'plan-b'];

      const days = await service.dailySubscriptionStats(from, to, [
        'plan-b',
        'plan-a',
      ]);
      const eachOnItsOwn = await Promise.all(
        eachDayOfInterval({ start: from, end: to }).map(day =>
          service.generateDailyData(endOfDay(day), memberPlanIds, from)
        )
      );

      expect(days).toHaveLength(50);
      expect(days).toEqual(eachOnItsOwn);
    });
  });
});
