import { forgetStatistics, statistics, StatisticsInput } from './statistics';
import { fakeContext } from './testing';

const subscriptionSummary = {
  activeAtStart: 100,
  activeAtEnd: 110,
  created: 30,
  replaced: 2,
  renewed: 40,
  deactivated: 20,
  overdue: 3,
  renewalRate: 65,
  cancellationRate: 35,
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

const upcoming = {
  upcomingFirstRenewals: 12,
  upcomingRepeatRenewals: 30,
  ending: 7,
  upcomingDeactivations: 5,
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
  SubscriptionStatistics: ({ untilNow, fromNow }: Record<string, unknown>) => ({
    ...(untilNow && { subscriptionSummary }),
    ...(fromNow && { upcoming }),
  }),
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
  beforeEach(() => forgetStatistics());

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
        renewal_rate_percent: 65,
        cancellation_rate_percent: 35,
        upcoming: {
          renewals: 42,
          first_renewals: 12,
          repeat_renewals: 30,
          ending: 12,
          cancelled: 5,
        },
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
        /active.*new.*ended.*overdue.*renewal_rate.*upcoming.*paid.*by hand.*still_open/s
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
    expect(await note(['articles'])).toBe(
      'The numbers may be up to a minute old.'
    );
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

  it('counts until today and looks ahead from today', async () => {
    const days = async (input: StatisticsInput) => {
      const { asked, result } = await ask({
        about: ['subscriptions'],
        ...input,
      });
      const { start, end, today, last, untilNow, fromNow } = asked[0]
        .variables as Record<string, any>;

      return {
        counted: untilNow && [localDay(start), localDay(end)],
        ahead: fromNow && [localDay(today), localDay(last)],
        shown: Object.keys(result.subscriptions ?? {}),
        note: result.note,
      };
    };

    const past = await days({ from: '2026-11', to: '2026-11' });

    expect(past).toMatchObject({
      counted: ['2026-11-1', '2026-11-30'],
      ahead: false,
    });
    expect(past.shown).not.toContain('upcoming');
    expect(past.note).not.toMatch(/upcoming/);

    const untilToday = await days({ from: '2026-12', to: 'today' });

    expect(untilToday).toMatchObject({
      counted: ['2026-12-1', '2026-12-17'],
      ahead: false,
    });

    const both = await days({ from: '2026-12', to: '2027-01' });

    expect(both).toMatchObject({
      counted: ['2026-12-1', '2026-12-17'],
      ahead: ['2026-12-17', '2027-1-31'],
    });
    expect(both.note).toMatch(/active_at_end is as of today/);
    expect(both.note).toMatch(/`upcoming` is from today until `to`/);

    const future = await days({ from: '2027-01', to: '2027-01' });

    expect(future).toMatchObject({
      counted: false,
      ahead: ['2027-1-1', '2027-1-31'],
      shown: ['upcoming'],
    });
    expect(future.note).toMatch(/`upcoming` is from `from` until `to`/);
    expect(future.note).not.toMatch(/active_at_end|overdue|today/);
  });

  it('says that renewals are due, not done, and what ends', async () => {
    const { result } = await ask({
      from: '2026-12',
      to: '2027-01',
      about: ['subscriptions'],
    });

    expect(result.note).toMatch(/due for renewal/);
    expect(result.note).toMatch(/depends on payment/);
    expect(result.note).toMatch(/`ending`.*`cancelled` of them/);
    expect(result.note).not.toMatch(/will renew/);
    expect(statistics.description).toMatch(/due for renewal/);
    expect(statistics.description).not.toMatch(/will renew/);
  });

  it('claims only the numbers it has, so gift codes, print issues or mails are counted elsewhere', () => {
    expect(statistics.description).not.toMatch(/every question/);
    expect(statistics.description).toMatch(
      /questions about subscriptions, revenue or articles/
    );
  });

  it('splits the time where the day of the server ends', async () => {
    const zone = process.env.TZ;
    process.env.TZ = 'UTC';

    try {
      const context = fakeContext(answers, {
        permissions: ALL,
        now: new Date('2026-12-16T23:30:00Z'),
      });

      await statistics.run(
        { from: '2026-12', to: '2026-12-31', about: ['subscriptions'] },
        context
      );

      const { end, today } = context.asked[0].variables as Record<
        string,
        string
      >;

      expect(localDay(end)).toBe('2026-12-16');
      expect(localDay(today)).toBe('2026-12-16');
    } finally {
      process.env.TZ = zone;
    }
  });

  it('leaves out a rate if nothing came to its end', async () => {
    const { subscriptions } = await statistics.run(
      { about: ['subscriptions'] },
      fakeContext(
        {
          SubscriptionStatistics: {
            subscriptionSummary: {
              ...subscriptionSummary,
              renewalRate: null,
              cancellationRate: null,
            },
          },
        },
        { permissions: ALL }
      )
    );

    expect(subscriptions).not.toHaveProperty('renewal_rate_percent');
    expect(subscriptions).not.toHaveProperty('cancellation_rate_percent');
    expect(subscriptions).toHaveProperty('why_ended');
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

  it('says so if it shows only the largest plans', async () => {
    const plans = Array.from({ length: 34 }, (_, index) => `Plan ${index}`);
    const context = fakeContext(
      {
        ...answers,
        SubscriptionStatistics: {
          subscriptionSummary: {
            ...subscriptionSummary,
            byMemberPlan: plans.map(memberPlan => ({
              memberPlan,
              activeAtEnd: 1,
              created: 0,
              deactivated: 0,
            })),
          },
        },
        RevenueStatistics: {
          revenueSummary: [
            {
              ...revenueSummary,
              byMemberPlan: plans.map(memberPlan => ({
                memberPlan,
                amount: 100,
                invoiceCount: 1,
              })),
            },
          ],
        },
      },
      { permissions: ALL }
    );
    const result = await statistics.run(
      { about: ['subscriptions', 'revenue'], to: '2026-11' },
      context
    );

    expect(result.subscriptions?.by_plan).toHaveLength(30);
    expect(result.revenue?.[0].by_plan).toHaveLength(30);
    expect(result.note).toContain(
      'by_plan of subscriptions shows the 30 largest of 34 plans.'
    );
    expect(result.note).toContain(
      'by_plan of revenue shows the 30 largest of 34 plans.'
    );
  });

  it('does not mention the largest plans if all are there', async () => {
    const { result } = await ask({ from: '2026-11', to: '2026-12' });

    expect(result.note).not.toMatch(/largest/);
  });

  describe('for a minute', () => {
    const at = (seconds: number, permissions = ALL) =>
      fakeContext(answers, {
        permissions,
        now: new Date(Date.parse('2026-12-17T12:00:00Z') + seconds * 1000),
      });

    const askAt = async (
      input: StatisticsInput,
      seconds: number,
      permissions = ALL
    ) => {
      const context = at(seconds, permissions);
      const result = await statistics.run(input, context);

      return { result, asked: context.asked.length };
    };

    it('answers the same question again without asking the database', async () => {
      const first = await askAt({ from: '2026-11' }, 0);
      const again = await askAt({ from: '2026-11' }, 59);

      expect(first.asked).toBe(3);
      expect(again).toEqual({ result: first.result, asked: 0 });
      expect(again.result.note).toMatch(/may be up to a minute old/);
    });

    it('asks the database again after a minute', async () => {
      await askAt({ from: '2026-11' }, 0);

      expect((await askAt({ from: '2026-11' }, 61)).asked).toBe(3);
    });

    it('never shares an answer between people with different rights', async () => {
      await askAt({ from: '2026-11' }, 0, ALL);

      const fewer = await askAt({ from: '2026-11' }, 1, [
        'CAN_GET_SUBSCRIPTIONS',
      ]);

      expect(fewer.asked).toBe(2);
      expect(fewer.result).not.toHaveProperty('revenue');
      expect(fewer.result.not_allowed).toMatch(/revenue/);
    });

    it('keeps apart other days and other topics, but not the order of the topics', async () => {
      await askAt({ from: '2026-11', about: ['revenue', 'articles'] }, 0);

      expect(
        (await askAt({ from: '2026-11', about: ['articles', 'revenue'] }, 1))
          .asked
      ).toBe(0);
      expect(
        (await askAt({ from: '2026-10', about: ['revenue', 'articles'] }, 1))
          .asked
      ).toBe(2);
      expect(
        (await askAt({ from: '2026-11', about: ['revenue'] }, 1)).asked
      ).toBe(1);
    });

    it('counts a question asked twice at once only once', async () => {
      const [one, other] = [at(0), at(0)];

      await Promise.all([
        statistics.run({ from: '2026-11' }, one),
        statistics.run({ from: '2026-11' }, other),
      ]);

      expect(one.asked.length + other.asked.length).toBe(3);
    });

    it('answers someone who asks the same at once, even when the call of the other one fails', async () => {
      const hungUp = fakeContext({}, { permissions: ALL });
      const other = at(0);

      const [failed, answered] = await Promise.allSettled([
        statistics.run({ from: '2026-11' }, hungUp),
        statistics.run({ from: '2026-11' }, other),
      ]);

      expect(failed.status).toBe('rejected');
      expect(answered).toMatchObject({
        status: 'fulfilled',
        value: { subscriptions: { active_at_end: 110 } },
      });
      expect(other.asked).toHaveLength(3);
    });

    it('does not keep a failed answer', async () => {
      await expect(
        statistics.run(
          { from: '2026-11', about: ['revenue'] },
          fakeContext({}, { permissions: ALL })
        )
      ).rejects.toThrow(/Nobody expected/);

      expect(
        (await askAt({ from: '2026-11', about: ['revenue'] }, 1)).asked
      ).toBe(1);
    });

    it('keeps the last 100 answers', async () => {
      const day = (index: number) =>
        `2026-01-${String(1 + (index % 28)).padStart(2, '0')}`;
      const input = (index: number): StatisticsInput => ({
        from: day(index),
        to: `2026-${String(2 + Math.floor(index / 28)).padStart(2, '0')}-01`,
        about: ['revenue'],
      });

      for (let index = 0; index <= 100; index++) {
        await askAt(input(index), 0);
      }

      expect((await askAt(input(100), 1)).asked).toBe(0);
      expect((await askAt(input(1), 1)).asked).toBe(0);
      expect((await askAt(input(0), 1)).asked).toBe(1);
    });
  });
});
