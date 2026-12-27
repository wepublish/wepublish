import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { PrismaModule } from '@wepublish/nest-modules';
import { groupRows, matches, Row } from '../../testing/memory-query';
import { DashboardInvoiceService } from './dashboard-invoice.service';

const invoice = (
  createdAt: string,
  dueAt: string,
  {
    paidAt = null,
    canceledAt = null,
    manually = null,
    memberPlan = null,
    items,
    currency = 'CHF',
  }: {
    paidAt?: string | null;
    canceledAt?: string | null;
    manually?: string | null;
    memberPlan?: string | null;
    items: [quantity: number, amount: number][];
    currency?: string;
  }
): Row => ({
  createdAt: new Date(createdAt),
  dueAt: new Date(dueAt),
  paidAt: paidAt ? new Date(paidAt) : null,
  canceledAt: canceledAt ? new Date(canceledAt) : null,
  manuallySetAsPaidByUserId: manually,
  currency,
  mail: 'reader@example.com',
  items: items.map(([quantity, amount]) => ({ quantity, amount })),
  subscription: memberPlan ? { memberPlan: { name: memberPlan } } : null,
});

const invoices = [
  invoice('2026-10-25', '2026-11-01', {
    paidAt: '2026-11-01T00:00:00.000Z',
    memberPlan: 'Monthly',
    items: [[1, 1000]],
  }),
  invoice('2026-10-25', '2026-11-05', {
    paidAt: '2026-11-30T23:59:59.999Z',
    memberPlan: 'Yearly',
    items: [
      [1, 12000],
      [2, 250],
    ],
  }),
  invoice('2026-12-01', '2026-12-01', {
    paidAt: '2026-12-01T00:00:00.000Z',
    memberPlan: 'Monthly',
    items: [[1, 1000]],
  }),
  invoice('2026-12-02', '2026-12-02', {
    paidAt: '2026-12-02T10:00:00.000Z',
    items: [[3, 1500]],
  }),
  invoice('2026-12-03', '2026-12-03', {
    paidAt: '2026-12-03T10:00:00.000Z',
    canceledAt: '2026-12-04T10:00:00.000Z',
    memberPlan: 'Monthly',
    items: [[1, 1000]],
  }),
  invoice('2026-12-04', '2026-12-04', {
    paidAt: '2026-12-10T10:00:00.000Z',
    manually: 'user-1',
    memberPlan: 'Monthly',
    items: [
      [2, 700],
      [1, 50],
    ],
  }),
  invoice('2026-12-05', '2026-12-31T23:59:59.999Z', {
    memberPlan: 'Yearly',
    items: [
      [1, 12000],
      [2, 250],
    ],
  }),
  invoice('2026-12-05', '2026-11-01T00:00:00.000Z', {
    memberPlan: 'Monthly',
    items: [[1, 1000]],
  }),
  invoice('2026-12-05', '2026-12-20', {
    canceledAt: '2026-12-21T00:00:00.000Z',
    memberPlan: 'Monthly',
    items: [[1, 1000]],
  }),
  invoice('2026-12-06', '2027-01-01T00:00:00.000Z', {
    paidAt: '2027-01-01T00:00:00.000Z',
    memberPlan: 'Monthly',
    items: [[1, 1000]],
    currency: 'EUR',
  }),
  invoice('2026-12-05', '2027-01-01T00:00:00.000Z', {
    memberPlan: 'Monthly',
    items: [[1, 1000]],
  }),
];

describe('DashboardInvoiceService.revenueSummary', () => {
  let service: DashboardInvoiceService;
  let prisma: PrismaClient;
  let stored: Row[];

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [DashboardInvoiceService],
    }).compile();

    prisma = module.get<PrismaClient>(PrismaClient);
    service = module.get(DashboardInvoiceService);
    stored = invoices;

    const answer = (
      table: object,
      method: string,
      implementation: (args: any) => unknown
    ) =>
      vi
        .spyOn(table as any, method)
        .mockImplementation((async (args: any) => implementation(args)) as any);

    answer(prisma.invoice, 'findMany', ({ where }) =>
      stored.filter(row => matches(row, where))
    );
    answer(
      prisma.invoice,
      'count',
      ({ where }) => stored.filter(row => matches(row, where)).length
    );
    answer(prisma.invoice, 'groupBy', args => {
      expect(args).toEqual({
        by: ['currency'],
        orderBy: { _max: { createdAt: 'desc' } },
      });

      return groupRows(
        [...stored].sort((a, b) => +b['createdAt'] - +a['createdAt']),
        args
      );
    });
    answer(prisma.invoiceItem, 'groupBy', args =>
      groupRows(
        stored.flatMap(row =>
          row['items'].map((item: Row) => ({ ...item, invoices: row }))
        ),
        args
      )
    );
  });

  const start = new Date('2026-11-01T00:00:00.000Z');
  const end = new Date('2027-01-01T00:00:00.000Z');

  test('sums up the range', async () => {
    await expect(service.revenueSummary(start, end)).resolves.toEqual([
      {
        start,
        end,
        currency: 'CHF',
        amount: 20000,
        invoiceCount: 5,
        manuallyPaidAmount: 1450,
        manuallyPaidCount: 1,
        openAmount: 13500,
        openCount: 2,
        byMemberPlan: [
          { memberPlan: 'Yearly', amount: 12500, invoiceCount: 1 },
          { memberPlan: null, amount: 4500, invoiceCount: 1 },
          { memberPlan: 'Monthly', amount: 3000, invoiceCount: 3 },
        ],
        byMonth: [
          { month: '2026-11', amount: 13500, invoiceCount: 2 },
          { month: '2026-12', amount: 6500, invoiceCount: 3 },
        ],
      },
    ]);
  });

  test('never adds up different currencies, the highest amount comes first', async () => {
    stored = [
      ...invoices,
      invoice('2026-11-02', '2026-11-02', {
        paidAt: '2026-11-03T00:00:00.000Z',
        memberPlan: 'Monthly',
        items: [[1, 900]],
        currency: 'EUR',
      }),
      invoice('2026-11-02', '2026-11-02', {
        memberPlan: 'Monthly',
        items: [[1, 70]],
        currency: 'EUR',
      }),
    ];

    const summaries = await service.revenueSummary(start, end);

    expect(summaries).toMatchObject([
      { currency: 'CHF', amount: 20000, openAmount: 13500 },
      {
        currency: 'EUR',
        amount: 900,
        invoiceCount: 1,
        manuallyPaidAmount: 0,
        openAmount: 70,
        openCount: 1,
        byMemberPlan: [{ memberPlan: 'Monthly', amount: 900, invoiceCount: 1 }],
        byMonth: [
          { month: '2026-11', amount: 900, invoiceCount: 1 },
          { month: '2026-12', amount: 0, invoiceCount: 0 },
        ],
      },
    ]);
  });

  test.each([
    ['only open', { items: [[1, 70]] }],
    [
      'only set as paid by hand',
      { items: [[1, 70]], paidAt: '2026-11-03', manually: 'user-1' },
    ],
  ])('lists a currency whose invoices are %s', async (_, overrides) => {
    stored = [
      ...invoices,
      invoice('2026-11-02', '2026-11-02', {
        ...(overrides as { items: [number, number][] }),
        currency: 'EUR',
      }),
    ];

    const summaries = await service.revenueSummary(start, end);

    expect(summaries.map(({ currency }) => currency)).toEqual(['CHF', 'EUR']);
  });

  test.each([
    ['two months', start, end],
    ['one day', start, new Date('2026-11-02T00:00:00.000Z')],
    [
      'a range that starts and ends within a month',
      new Date('2026-11-30T12:00:00.000Z'),
      new Date('2026-12-02T10:00:00.001Z'),
    ],
  ])('adds up to the revenue of %s', async (_, from, to) => {
    const revenue = await service.revenue(from, to);
    const [summary] = await service.revenueSummary(from, to);

    expect(summary).toMatchObject({
      amount: revenue.reduce((sum, { amount }) => sum + amount, 0),
      invoiceCount: revenue.length,
    });
  });

  test('lists a month without revenue', async () => {
    const [{ byMonth }] = await service.revenueSummary(
      new Date('2026-10-15T00:00:00.000Z'),
      new Date('2026-11-15T00:00:00.000Z')
    );

    expect(byMonth).toEqual([
      { month: '2026-10', amount: 0, invoiceCount: 0 },
      { month: '2026-11', amount: 1000, invoiceCount: 1 },
    ]);
  });

  test('is empty if there are no invoices at all', async () => {
    stored = [];

    await expect(service.revenueSummary(start, end)).resolves.toEqual([]);
  });

  test.each([
    [
      'without invoices in it',
      new Date('2025-11-01T00:00:00.000Z'),
      new Date('2025-11-02T00:00:00.000Z'),
      [{ month: '2025-11', amount: 0, invoiceCount: 0 }],
    ],
    ['that ends before it starts', end, start, []],
    ['without length', start, start, []],
  ])(
    'is zero in the newest currency for a range %s',
    async (_, from, to, byMonth) => {
      await expect(service.revenueSummary(from, to)).resolves.toEqual([
        {
          start: from,
          end: to,
          currency: 'EUR',
          amount: 0,
          invoiceCount: 0,
          manuallyPaidAmount: 0,
          manuallyPaidCount: 0,
          openAmount: 0,
          openCount: 0,
          byMemberPlan: [],
          byMonth,
        },
      ]);
    }
  );

  test('refuses more than 36 months before it asks the database', async () => {
    await expect(
      service.revenueSummary(new Date('1900-01-01'), end)
    ).rejects.toThrow(BadRequestException);

    expect(prisma.invoice.findMany).not.toHaveBeenCalled();
    expect(prisma.invoice.groupBy).not.toHaveBeenCalled();
    expect(prisma.invoice.count).not.toHaveBeenCalled();
  });

  test('reads only dates, amounts and the name of the member plan', async () => {
    await service.revenueSummary(start, end);

    expect(prisma.invoice.findMany).toHaveBeenCalledTimes(2);
    expect(prisma.invoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: {
          paidAt: true,
          items: { select: { quantity: true, amount: true } },
          subscription: {
            select: { memberPlan: { select: { name: true } } },
          },
        },
      })
    );
  });
});
