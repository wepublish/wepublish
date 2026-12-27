import { Injectable } from '@nestjs/common';
import { Currency, Prisma, PrismaClient } from '@prisma/client';
import { DashboardInvoice, RevenueSummary } from './dashboard-invoice.model';
import { ok } from 'assert';
import { assertSummaryRange, monthOf, monthsOf } from '../summary-range';

const revenueWhere = (start: Date, end: Date): Prisma.InvoiceWhereInput => ({
  paidAt: {
    gte: start,
    lt: end,
  },
  manuallySetAsPaidByUserId: null,
});

const amountOf = (items: { amount: number; quantity: number }[]) =>
  items.reduce((sum, item) => sum + item.amount * item.quantity, 0);

const sumUp = (payments: { amount: number }[]) => ({
  amount: payments.reduce((sum, { amount }) => sum + amount, 0),
  invoiceCount: payments.length,
});

@Injectable()
export class DashboardInvoiceService {
  constructor(private prisma: PrismaClient) {}

  async expectedRevenue(start: Date, end: Date): Promise<DashboardInvoice[]> {
    const data = await this.prisma.invoice.findMany({
      where: {
        OR: [
          {
            dueAt: {
              gte: start,
              lt: end,
            },
          },
          {
            paidAt: {
              gte: start,
              lt: end,
            },
          },
        ],
        canceledAt: null,
        manuallySetAsPaidByUserId: null,
      },
      orderBy: {
        dueAt: 'desc',
      },
      include: {
        items: true,
        subscription: {
          select: {
            memberPlan: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    });

    return data.map(({ items, subscription, dueAt, paidAt }) => ({
      paidAt: paidAt ?? undefined,
      dueAt,
      memberPlan: subscription?.memberPlan?.name,
      amount: amountOf(items),
    }));
  }

  async revenue(start: Date, end: Date): Promise<DashboardInvoice[]> {
    const data = await this.prisma.invoice.findMany({
      where: revenueWhere(start, end),
      orderBy: {
        paidAt: 'desc',
      },
      include: {
        items: {
          select: {
            quantity: true,
            amount: true,
          },
        },
        subscription: {
          select: {
            memberPlan: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    });

    return data.map(({ items, subscription, dueAt, paidAt }) => {
      ok(paidAt);

      return {
        paidAt,
        dueAt,
        memberPlan: subscription?.memberPlan?.name,
        amount: amountOf(items),
      };
    });
  }

  async revenueSummary(start: Date, end: Date): Promise<RevenueSummary[]> {
    assertSummaryRange(start, end);

    const currencies = await this.prisma.invoice.groupBy({
      by: ['currency'],
      orderBy: { _max: { createdAt: 'desc' } },
    });
    const summaries = await Promise.all(
      currencies.map(({ currency }) =>
        this.revenueSummaryIn(currency, start, end)
      )
    );
    const used = summaries.filter(
      ({ invoiceCount, manuallyPaidCount, openCount }) =>
        invoiceCount + manuallyPaidCount + openCount > 0
    );

    return used.length ?
        used.sort((a, b) => b.amount - a.amount)
      : summaries.slice(0, 1);
  }

  private async revenueSummaryIn(
    currency: Currency,
    start: Date,
    end: Date
  ): Promise<RevenueSummary> {
    const [invoices, manuallyPaid, open] = await Promise.all([
      this.prisma.invoice.findMany({
        where: { ...revenueWhere(start, end), currency },
        select: {
          paidAt: true,
          items: { select: { quantity: true, amount: true } },
          subscription: {
            select: { memberPlan: { select: { name: true } } },
          },
        },
      }),
      this.invoiceTotal({
        ...revenueWhere(start, end),
        manuallySetAsPaidByUserId: { not: null },
        currency,
      }),
      this.invoiceTotal({
        dueAt: { gte: start, lt: end },
        paidAt: null,
        canceledAt: null,
        currency,
      }),
    ]);

    const payments = invoices.map(({ paidAt, items, subscription }) => {
      ok(paidAt);

      return {
        month: monthOf(paidAt),
        memberPlan: subscription?.memberPlan.name ?? null,
        amount: amountOf(items),
      };
    });
    const memberPlans = [
      ...new Set(payments.map(({ memberPlan }) => memberPlan)),
    ];

    return {
      start,
      end,
      currency,
      ...sumUp(payments),
      manuallyPaidAmount: manuallyPaid.amount,
      manuallyPaidCount: manuallyPaid.count,
      openAmount: open.amount,
      openCount: open.count,
      byMemberPlan: memberPlans
        .map(memberPlan => ({
          memberPlan,
          ...sumUp(
            payments.filter(payment => payment.memberPlan === memberPlan)
          ),
        }))
        .sort((a, b) => b.amount - a.amount || b.invoiceCount - a.invoiceCount),
      byMonth: monthsOf(start, new Date(end.getTime() - 1)).map(
        ({ month }) => ({
          month,
          ...sumUp(payments.filter(payment => payment.month === month)),
        })
      ),
    };
  }

  private async invoiceTotal(where: Prisma.InvoiceWhereInput) {
    const [count, items] = await Promise.all([
      this.prisma.invoice.count({ where }),
      this.prisma.invoiceItem.groupBy({
        by: ['quantity', 'amount'],
        where: { invoices: where },
        _count: true,
      }),
    ]);

    return {
      count,
      amount: items.reduce(
        (sum, { quantity, amount, _count }) => sum + quantity * amount * _count,
        0
      ),
    };
  }
}
