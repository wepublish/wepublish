import { statistics, StatisticsInput } from './statistics';
import { fakeContext } from './testing';

const subscriptionSummary = {
  activeAtStart: 100,
  activeAtEnd: 110,
  created: 30,
  replaced: 2,
  renewed: 40,
  deactivated: 20,
  overdue: 3,
  byMemberPlan: [
    { memberPlan: 'Abo', activeAtEnd: 90, created: 20, deactivated: 15 },
    { memberPlan: 'Gönner:in', activeAtEnd: 20, created: 10, deactivated: 5 },
  ],
  byMonth: [
    { month: '2026-11', activeAtEnd: 105, created: 15, deactivated: 10 },
    { month: '2026-12', activeAtEnd: 110, created: 15, deactivated: 10 },
  ],
  deactivationReasons: [
    { reason: 'invoiceNotPaid', count: 12 },
    { reason: 'userSelfDeactivated', count: 8 },
  ],
};

const revenueSummary = {
  currency: 'CHF',
  amount: 1234550,
  invoiceCount: 80,
  manuallyPaidAmount: 5000,
  manuallyPaidCount: 1,
  openAmount: 999,
  openCount: 2,
  byMemberPlan: [
    { memberPlan: 'Abo', amount: 1000000, invoiceCount: 70 },
    { memberPlan: null, amount: 234550, invoiceCount: 10 },
  ],
  byMonth: [
    { month: '2026-11', amount: 1234550, invoiceCount: 80 },
    { month: '2026-12', amount: 0, invoiceCount: 0 },
  ],
};

const answers = {
  SubscriptionStatistics: { subscriptionSummary },
  RevenueStatistics: { revenueSummary: [revenueSummary] },
  ArticleStatistics: {
    articles: { totalCount: 321 },
    hotAndTrending: [
      {
        id: 'x1',
        url: '/a/x1',
        published: { title: 'Budget' },
      },
      { id: 'x2', url: '/a/x2', published: null },
    ],
  },
};

const ALL = ['CAN_GET_SUBSCRIPTIONS', 'CAN_GET_INVOICES'];

const ask = async (input: StatisticsInput, permissions = ALL) => {
  const context = fakeContext(answers, { permissions });

  return {
    result: await statistics.run(input, context),
    asked: context.asked,
  };
};

const localDay = (text: string) => {
  const date = new Date(text);

  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-');
};

describe('statistics', () => {
  it('answers with numbers a person would say', async () => {
    const { result } = await ask({ from: '2026-11', to: '2026-12' });

    expect(result).toEqual({
      from: '2026-11-01',
      to: '2026-12-31',
      subscriptions: {
        active_at_start: 100,
        active_at_end: 110,
        change: 10,
        new: 30,
        ended: 20,
        renewed: 40,
        changed_plan: 2,
        overdue: 3,
        by_plan: [
          { plan: 'Abo', active_at_end: 90, new: 20, ended: 15 },
          { plan: 'Gönner:in', active_at_end: 20, new: 10, ended: 5 },
        ],
        by_month: [
          { month: '2026-11', active_at_end: 105, new: 15, ended: 10 },
          { month: '2026-12', active_at_end: 110, new: 15, ended: 10 },
        ],
        why_ended: { invoiceNotPaid: 12, userSelfDeactivated: 8 },
      },
      revenue: [
        {
          currency: 'CHF',
          paid: 12345.5,
          invoices: 80,
          set_as_paid_by_hand: 50,
          still_open: 9.99,
          by_plan: [
            { plan: 'Abo', paid: 10000, invoices: 70 },
            { plan: '(without subscription)', paid: 2345.5, invoices: 10 },
          ],
          by_month: [
            { month: '2026-11', paid: 12345.5, invoices: 80 },
            { month: '2026-12', paid: 0, invoices: 0 },
          ],
        },
      ],
      articles: {
        published: 321,
        most_read: [
          {
            id: 'article:x1',
            title: 'Budget',
            url: 'https://example.ch/a/x1',
          },
        ],
      },
      note: expect.stringMatching(
        /active.*new.*ended.*overdue.*paid.*by hand.*still_open/s
      ),
    });
  });

  it('explains only what it shows', async () => {
    const note = async (about: StatisticsInput['about']) =>
      (await ask({ from: '2026-11', about })).result.note;

    expect(await note(['revenue'])).toMatch(/still_open/);
    expect(await note(['revenue'])).not.toMatch(/overdue/);
    expect(await note(['subscriptions'])).toMatch(/overdue/);
    expect(await note(['subscriptions'])).not.toMatch(/still_open/);
    expect(await note(['articles'])).toBeUndefined();
  });

  it('covers the last twelve months if no time is given', async () => {
    const { result } = await ask({});

    expect(result).toMatchObject({ from: '2026-01-01', to: '2026-12-17' });
  });

  it('covers until today if only the start is given, and one year if only the end is', async () => {
    expect((await ask({ from: '2025' })).result).toMatchObject({
      from: '2025-01-01',
      to: '2026-12-17',
    });
    expect((await ask({ to: '2025' })).result).toMatchObject({
      from: '2025-01-01',
      to: '2025-12-31',
    });
  });

  it('means the days asked for wherever the server stands', async () => {
    const { asked } = await ask({ from: '2026-11-03', to: '2026-11-04' });
    const [subscriptions, revenue, articles] = asked.map(
      ({ variables }) => variables as Record<string, any>
    );

    expect(localDay(subscriptions.start)).toBe('2026-11-3');
    expect(localDay(subscriptions.end)).toBe('2026-11-4');
    expect(new Date(subscriptions.start).getHours()).toBe(12);
    expect(localDay(revenue.start)).toBe('2026-11-3');
    expect(new Date(revenue.start).getHours()).toBe(0);
    expect(localDay(revenue.end)).toBe('2026-11-5');
    expect(articles.filter).toEqual({
      published: true,
      includeHidden: true,
      publicationDateFrom: {
        comparison: 'GreaterThanOrEqual',
        date: '2026-11-02T23:00:00.000Z',
      },
      publicationDateTo: {
        comparison: 'LowerThan',
        date: '2026-11-04T23:00:00.000Z',
      },
    });
    expect(articles.untilNow).toBe(false);
  });

  it('says if nobody knows what was read', async () => {
    const note = async (input: StatisticsInput, hotAndTrending?: unknown[]) =>
      (
        await statistics.run(
          { about: ['articles'], ...input },
          fakeContext({
            ArticleStatistics: {
              articles: { totalCount: 3 },
              ...(hotAndTrending && { hotAndTrending }),
            },
          })
        )
      ).note;

    expect(await note({}, [])).toMatch(/no numbers about reading/i);
    expect(await note({ to: '2026-11' })).toMatch(/only up to today/i);
  });

  it('asks only for what is wanted', async () => {
    const { asked, result } = await ask({ about: ['revenue'] });

    expect(asked.map(({ name }) => name)).toEqual(['RevenueStatistics']);
    expect(Object.keys(result)).toEqual(['from', 'to', 'revenue', 'note']);
  });

  it('says what the person may not see', async () => {
    const { asked, result } = await ask({}, []);

    expect(asked.map(({ name }) => name)).toEqual(['ArticleStatistics']);
    expect(result.not_allowed).toMatch(/subscriptions and revenue/);
    expect(result).not.toHaveProperty('subscriptions');
  });

  it('refuses if the person may see nothing of it', async () => {
    await expect(
      ask({ about: ['subscriptions'] }, ['CAN_GET_INVOICES'])
    ).rejects.toThrow(/may not see/);
  });
});
