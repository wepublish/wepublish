import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { PrismaModule } from '@wepublish/nest-modules';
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
    replaces = null,
    deactivated,
    periods = [],
  }: {
    replaces?: string | null;
    deactivated?: [date: string, reason: string];
    periods?: string[];
  } = {}
): Row => ({
  id,
  memberPlanID,
  createdAt: new Date(createdAt),
  paidUntil: paidUntil ? new Date(paidUntil) : null,
  autoRenew: true,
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
            _count: { periods: row['periods'].length },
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
      activeAtStart: 10,
      activeAtEnd: 7,
      created: 2,
      replaced: 1,
      renewed: 3,
      deactivated: 3,
      overdue: 3,
      byMemberPlan: [
        {
          memberPlanId: 'plan-b',
          memberPlan: 'Abo B',
          activeAtEnd: 4,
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
          activeAtEnd: 10,
          created: 1,
          replaced: 0,
          renewed: 1,
          deactivated: 1,
        },
        {
          month: '2023-02',
          activeAtEnd: 9,
          created: 0,
          replaced: 1,
          renewed: 2,
          deactivated: 1,
        },
        {
          month: '2023-03',
          activeAtEnd: 7,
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
      activeAtStart: 10,
      activeAtEnd: 10,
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
});
