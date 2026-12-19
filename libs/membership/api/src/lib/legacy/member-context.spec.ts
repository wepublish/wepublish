import { BadRequestException } from '@nestjs/common';
import {
  PaymentPeriodicity,
  PrismaClient,
  SubscriptionDeactivationReason,
  SubscriptionEvent,
} from '@prisma/client';
import { MailContext } from '@wepublish/mail/api';

import { MemberContext } from './member-context';

const subscription = {
  id: 'subscription-1',
  userID: 'user-1',
  memberPlanID: 'plan-1',
  paidUntil: null,
  startsAt: new Date('2026-10-01T00:00:00.000Z'),
};
const invoice = { id: 'invoice-1', items: [] };

const setup = () => {
  const prisma = {
    memberPlan: {
      findUnique: vi
        .fn()
        .mockResolvedValue({ id: 'plan-1', maxCount: null, currency: 'CHF' }),
    },
    subscription: {
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockResolvedValue(subscription),
      update: vi.fn().mockResolvedValue(subscription),
    },
    user: {
      findUnique: vi
        .fn()
        .mockResolvedValue({ id: 'user-1', email: 'reader@example.com' }),
    },
    $transaction: vi.fn((run: (tx: unknown) => Promise<unknown>) =>
      run(prisma)
    ),
  };

  const mailContext = { sendMail: vi.fn().mockResolvedValue(undefined) };

  const context = new MemberContext({
    prisma: prisma as unknown as PrismaClient,
    paymentProviders: [],
    mailContext: mailContext as unknown as MailContext,
  });
  vi.spyOn(context, 'renewSubscriptionForUser').mockResolvedValue(
    invoice as never
  );
  vi.spyOn(context, 'getSubscriptionTemplateAction').mockResolvedValue({
    mailTemplateId: 'template-1',
    sendAsLetter: true,
  });

  return { context, mailContext, prisma };
};

const createInput = {
  userID: 'user-1',
  paymentMethodID: 'payment-method-1',
  paymentPeriodicity: PaymentPeriodicity.yearly,
  monthlyAmount: 1000,
  memberPlanID: 'plan-1',
  properties: [],
  autoRenew: true,
  extendable: true,
};

describe('MemberContext.createSubscription', () => {
  it('sends the subscribe mail', async () => {
    const { context, mailContext } = setup();

    await context.createSubscription(createInput);

    expect(mailContext.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ mailTemplateId: 'template-1' })
    );
  });

  it('tells the mail log which subscription the mail is about', async () => {
    const { context, mailContext } = setup();

    await context.createSubscription(createInput);

    expect(mailContext.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ subscriptionId: 'subscription-1' })
    );
  });

  it('hands the letter switch of the event to the mail', async () => {
    const { context, mailContext } = setup();

    await context.createSubscription(createInput);

    expect(mailContext.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ asLetter: true })
    );
  });

  // An editor creating a subscription by hand chooses whether the reader is
  // mailed; the subscription and its invoice are created either way.
  it('sends no mail with skipMail', async () => {
    const { context, mailContext } = setup();

    await expect(
      context.createSubscription({ ...createInput, skipMail: true })
    ).resolves.toEqual({ subscription, invoice });
    expect(mailContext.sendMail).not.toHaveBeenCalled();
  });
});

describe('MemberContext.importSubscription', () => {
  const NOW = new Date('2026-11-19T10:00:00Z');

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // The only record that a subscription came from another system: filters and
  // flows tell legacy subscriptions apart by it.
  it('records when the subscription was imported', async () => {
    const { context, prisma } = setup();

    await context.importSubscription({
      ...createInput,
      startsAt: new Date('2027-01-01T00:00:00Z'),
      skipMail: true,
    });

    expect(prisma.subscription.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ importedAt: NOW }),
      })
    );
  });

  // A migration brings the reader's billing history along: every period that
  // was paid in the old system becomes an invoice and a period here.
  describe('with periods', () => {
    const first = {
      startsAt: new Date('2024-03-01T00:00:00Z'),
      endsAt: new Date('2025-02-28T00:00:00Z'),
      amount: 5900,
      paid: true,
      paidAt: new Date('2024-03-20T00:00:00Z'),
      invoiceDescription: 'Basic 2024 (Rg 4711)',
    };
    const second = {
      startsAt: new Date('2025-03-01T00:00:00Z'),
      endsAt: new Date('2026-02-28T00:00:00Z'),
      amount: 6100,
      paid: true,
    };
    const open = {
      startsAt: new Date('2026-03-01T00:00:00Z'),
      endsAt: new Date('2027-02-28T00:00:00Z'),
      amount: 6100,
      paid: false,
    };

    const setupPeriods = () => {
      const base = setup();
      const invoices = {
        create: vi.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: `invoice-${data.dueAt.toISOString()}`,
            items: [],
          })
        ),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      };
      Object.assign(base.prisma, { invoice: invoices });

      return { ...base, invoices };
    };

    it('creates one invoice per period, oldest first', async () => {
      const { context, invoices } = setupPeriods();

      await context.importSubscription({
        ...createInput,
        startsAt: first.startsAt,
        periods: [second, first],
      });

      expect(invoices.create.mock.calls.map(([args]) => args.data)).toEqual([
        expect.objectContaining({
          subscriptionID: 'subscription-1',
          description: 'Basic 2024 (Rg 4711)',
          dueAt: first.startsAt,
          scheduledDeactivationAt: first.endsAt,
          paidAt: first.paidAt,
          items: { create: expect.objectContaining({ amount: 5900 }) },
        }),
        expect.objectContaining({
          dueAt: second.startsAt,
          items: { create: expect.objectContaining({ amount: 6100 }) },
        }),
      ]);
    });

    it('creates the period of each invoice', async () => {
      const { context, prisma } = setupPeriods();

      await context.importSubscription({
        ...createInput,
        startsAt: first.startsAt,
        periods: [first, second],
      });

      expect(
        prisma.subscription.update.mock.calls.map(
          ([args]) => args.data.periods.create
        )
      ).toEqual([
        {
          startsAt: first.startsAt,
          endsAt: first.endsAt,
          amount: 5900,
          paymentPeriodicity: PaymentPeriodicity.yearly,
          invoiceID: `invoice-${first.startsAt.toISOString()}`,
        },
        expect.objectContaining({
          startsAt: second.startsAt,
          invoiceID: `invoice-${second.startsAt.toISOString()}`,
        }),
      ]);
    });

    it('dates a paid period without a payment day to its start', async () => {
      const { context, invoices } = setupPeriods();

      await context.importSubscription({
        ...createInput,
        startsAt: second.startsAt,
        periods: [second],
      });

      expect(invoices.create.mock.calls[0][0].data.paidAt).toEqual(
        second.startsAt
      );
    });

    it('leaves the invoice of an unpaid period open', async () => {
      const { context, invoices } = setupPeriods();

      await context.importSubscription({
        ...createInput,
        startsAt: open.startsAt,
        periods: [open],
      });

      expect(invoices.create.mock.calls[0][0].data).not.toHaveProperty(
        'paidAt'
      );
    });

    // Left open, the nightly run would charge the old invoice or end the
    // subscription as unpaid, whatever was paid since.
    it('cancels the invoice of an unpaid period that is over', async () => {
      const { context, invoices } = setupPeriods();
      const missed = {
        startsAt: new Date('2023-03-01T00:00:00Z'),
        endsAt: new Date('2024-02-29T00:00:00Z'),
        amount: 5900,
        paid: false,
      };

      await context.importSubscription({
        ...createInput,
        startsAt: missed.startsAt,
        periods: [missed, first, open],
      });

      const [old, paid, current] = invoices.create.mock.calls.map(
        ([{ data }]) => data
      );
      expect(old.canceledAt).toEqual(NOW);
      expect(old).not.toHaveProperty('paidAt');
      expect(paid).not.toHaveProperty('canceledAt');
      expect(current).not.toHaveProperty('canceledAt');
    });

    it.each([
      [
        'that ends before it starts',
        { ...first, endsAt: new Date('2024-02-01T00:00:00Z') },
      ],
      ['with a negative amount', { ...first, amount: -1 }],
    ])('refuses a period %s, importing nothing', async (_, period) => {
      const { context, prisma, invoices } = setupPeriods();

      await expect(
        context.importSubscription({
          ...createInput,
          startsAt: first.startsAt,
          periods: [period],
        })
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.subscription.create).not.toHaveBeenCalled();
      expect(invoices.create).not.toHaveBeenCalled();
    });

    it('is paid until the end of the last paid period', async () => {
      const { context, prisma } = setupPeriods();

      await context.importSubscription({
        ...createInput,
        startsAt: first.startsAt,
        periods: [first, second, open],
      });

      expect(prisma.subscription.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ paidUntil: second.endsAt }),
        })
      );
    });

    it('keeps a paidUntil that was given', async () => {
      const { context, prisma } = setupPeriods();
      const paidUntil = new Date('2026-06-30T00:00:00Z');

      await context.importSubscription({
        ...createInput,
        startsAt: first.startsAt,
        paidUntil,
        periods: [first, second],
      });

      expect(prisma.subscription.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ paidUntil }),
        })
      );
    });

    it('sends no mail and starts no renewal', async () => {
      const { context, mailContext } = setupPeriods();

      await context.importSubscription({
        ...createInput,
        startsAt: first.startsAt,
        periods: [first],
      });

      expect(mailContext.sendMail).not.toHaveBeenCalled();
      expect(context.renewSubscriptionForUser).not.toHaveBeenCalled();
    });
  });

  // A subscription that ended in the old system arrives ended: no mail to the
  // reader and no call to a payment provider that never knew it.
  describe('with a deactivation reason', () => {
    const period = {
      startsAt: new Date('2020-03-01T00:00:00Z'),
      endsAt: new Date('2021-02-28T00:00:00Z'),
      amount: 5900,
      paid: true,
    };

    const setupDeactivation = () => {
      const base = setup();
      const invoices = {
        create: vi.fn().mockResolvedValue({ id: 'invoice-1', items: [] }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      };
      Object.assign(base.prisma, { invoice: invoices });

      return { ...base, invoices };
    };

    it('deactivates an expired subscription as of now', async () => {
      const { context, prisma } = setupDeactivation();

      await context.importSubscription({
        ...createInput,
        autoRenew: false,
        extendable: false,
        startsAt: period.startsAt,
        periods: [period],
        deactivationReason: SubscriptionDeactivationReason.userSelfDeactivated,
      });

      expect(prisma.subscription.update).toHaveBeenLastCalledWith({
        where: { id: 'subscription-1' },
        data: {
          deactivation: {
            create: {
              date: NOW,
              reason: SubscriptionDeactivationReason.userSelfDeactivated,
            },
          },
        },
      });
    });

    it('deactivates a subscription that is still paid for at its paid-until day', async () => {
      const { context, prisma } = setupDeactivation();
      const running = {
        ...period,
        startsAt: new Date('2026-03-01T00:00:00Z'),
        endsAt: new Date('2027-02-28T00:00:00Z'),
      };

      await context.importSubscription({
        ...createInput,
        autoRenew: false,
        extendable: false,
        startsAt: running.startsAt,
        periods: [running],
        deactivationReason: SubscriptionDeactivationReason.userSelfDeactivated,
      });

      expect(prisma.subscription.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: {
            deactivation: {
              create: expect.objectContaining({ date: running.endsAt }),
            },
          },
        })
      );
    });

    it('cancels the invoices that are still open', async () => {
      const { context, invoices } = setupDeactivation();

      await context.importSubscription({
        ...createInput,
        autoRenew: false,
        extendable: false,
        startsAt: period.startsAt,
        periods: [period],
        deactivationReason: SubscriptionDeactivationReason.userSelfDeactivated,
      });

      expect(invoices.updateMany).toHaveBeenCalledWith({
        where: {
          subscriptionID: 'subscription-1',
          paidAt: null,
          canceledAt: null,
        },
        data: { canceledAt: NOW },
      });
    });

    it('sends no deactivation mail', async () => {
      const { context, mailContext } = setupDeactivation();

      await context.importSubscription({
        ...createInput,
        autoRenew: false,
        extendable: false,
        startsAt: period.startsAt,
        periods: [period],
        deactivationReason: SubscriptionDeactivationReason.userSelfDeactivated,
      });

      expect(mailContext.sendMail).not.toHaveBeenCalled();
    });

    it('sends no welcome mail for one that would only have started', async () => {
      const { context, mailContext } = setupDeactivation();

      await context.importSubscription({
        ...createInput,
        autoRenew: false,
        extendable: false,
        startsAt: new Date('2027-01-01T00:00:00Z'),
        deactivationReason: SubscriptionDeactivationReason.userSelfDeactivated,
      });

      expect(mailContext.sendMail).not.toHaveBeenCalled();
    });

    it('also ends a subscription imported without periods', async () => {
      const { context, prisma } = setupDeactivation();

      await context.importSubscription({
        ...createInput,
        autoRenew: false,
        extendable: false,
        startsAt: period.startsAt,
        paidUntil: period.endsAt,
        deactivationReason: SubscriptionDeactivationReason.invoiceNotPaid,
      });

      expect(prisma.subscription.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: {
            deactivation: {
              create: {
                date: NOW,
                reason: SubscriptionDeactivationReason.invoiceNotPaid,
              },
            },
          },
        })
      );
    });
  });
});

// The importer takes a subscription that exists for imported and skips it on
// the next run: one left half-written would stay that way, an ended one even
// as a running subscription.
describe('MemberContext.importSubscription, all or nothing', () => {
  const NOW = new Date('2026-11-19T10:00:00Z');
  const paid = {
    startsAt: new Date('2024-03-01T00:00:00Z'),
    endsAt: new Date('2025-02-28T00:00:00Z'),
    amount: 5900,
    paid: true,
  };
  const later = {
    startsAt: new Date('2025-03-01T00:00:00Z'),
    endsAt: new Date('2026-02-28T00:00:00Z'),
    amount: 6100,
    paid: true,
  };
  const ended = {
    ...createInput,
    autoRenew: false,
    extendable: false,
    deactivationReason: SubscriptionDeactivationReason.userSelfDeactivated,
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Which writes ran outside a transaction, by name. */
  const setupTracked = () => {
    const base = setup();
    const outside: string[] = [];
    let open = 0;
    const prisma = Object.assign(base.prisma, {
      invoice: {
        create: vi.fn().mockResolvedValue({ id: 'invoice-1', items: [] }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    });

    prisma.$transaction.mockImplementation(async run => {
      open++;

      try {
        return await run(prisma);
      } finally {
        open--;
      }
    });

    const track = (name: string, write: ReturnType<typeof vi.fn>) => {
      const original = write.getMockImplementation();

      write.mockImplementation((...args: unknown[]) => {
        if (!open) {
          outside.push(name);
        }

        return original?.(...args);
      });
    };

    track('subscription.create', prisma.subscription.create);
    track('subscription.update', prisma.subscription.update);
    track('invoice.create', prisma.invoice.create);
    track('invoice.updateMany', prisma.invoice.updateMany);

    return { ...base, prisma, outside };
  };

  it('writes the subscription, its periods and its ending in one transaction', async () => {
    const { context, prisma, outside } = setupTracked();

    await context.importSubscription({
      ...ended,
      startsAt: paid.startsAt,
      periods: [paid, later],
    });

    expect(prisma.invoice.create).toHaveBeenCalledTimes(2);
    expect(prisma.invoice.updateMany).toHaveBeenCalledTimes(1);
    expect(outside).toEqual([]);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('fails as a whole when a period cannot be written', async () => {
    const { context, prisma, outside } = setupTracked();
    prisma.invoice.create.mockImplementationOnce(async () => ({
      id: 'invoice-1',
      items: [],
    }));
    prisma.invoice.create.mockImplementationOnce(async () => {
      throw new Error('connection lost');
    });

    await expect(
      context.importSubscription({
        ...ended,
        startsAt: paid.startsAt,
        periods: [paid, later],
      })
    ).rejects.toThrow('connection lost');

    // nothing written beside the transaction that is rolled back
    expect(outside).toEqual([]);
    expect(prisma.subscription.create).toHaveBeenCalledTimes(1);
    expect(prisma.invoice.updateMany).not.toHaveBeenCalled();
  });

  it('does the same for a subscription imported with one period', async () => {
    const { context, prisma, outside } = setupTracked();

    await context.importSubscription({
      ...ended,
      startsAt: paid.startsAt,
      paidUntil: paid.endsAt,
    });

    expect(prisma.invoice.create).toHaveBeenCalledTimes(1);
    expect(prisma.invoice.updateMany).toHaveBeenCalledTimes(1);
    expect(outside).toEqual([]);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  // The renewal writes with the client of the context, so the subscription
  // has to be there first.
  it('ends a subscription that would only have started in one transaction', async () => {
    const { context, prisma, outside } = setupTracked();

    await context.importSubscription({
      ...ended,
      startsAt: new Date('2027-01-01T00:00:00Z'),
    });

    expect(prisma.invoice.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.subscription.update).toHaveBeenCalledTimes(1);
    expect(outside).toEqual(['subscription.create']);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('looks the reader up before it writes anything', async () => {
    const { context, prisma } = setupTracked();
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      context.importSubscription({
        ...createInput,
        startsAt: paid.startsAt,
        periods: [paid],
      })
    ).rejects.toThrow();
    expect(prisma.subscription.create).not.toHaveBeenCalled();
  });
});

describe('MemberContext.createSubscription marker', () => {
  it('leaves a subscription created here unmarked', async () => {
    const { context, prisma } = setup();

    await context.createSubscription(createInput);

    expect(prisma.subscription.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.not.objectContaining({ importedAt: expect.anything() }),
      })
    );
  });
});

describe('MemberContext.createSubscription — Abo-Start', () => {
  it('stores the first printed issue the reader chose', async () => {
    const { context, prisma } = setup();

    await context.createSubscription({
      ...createInput,
      firstPrintIssueId: 'issue-117',
      firstPrintIssueAfter: true,
    });

    expect(prisma.subscription.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          firstPrintIssueId: 'issue-117',
          firstPrintIssueAfter: true,
        }),
      })
    );
  });

  it('stores no «after» without an issue', async () => {
    const { context, prisma } = setup();

    await context.createSubscription({
      ...createInput,
      firstPrintIssueAfter: true,
    });

    expect(prisma.subscription.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          firstPrintIssueId: null,
          firstPrintIssueAfter: false,
        }),
      })
    );
  });
});

describe('MemberContext.deactivateSubscription', () => {
  const deactivate = (context: MemberContext, skipMail?: boolean) => {
    vi.spyOn(context, 'cancelRemoteSubscription').mockResolvedValue();
    vi.spyOn(context, 'cancelInvoicesForSubscription').mockResolvedValue();

    return context.deactivateSubscription({
      subscription: subscription as never,
      deactivationReason: SubscriptionDeactivationReason.userSelfDeactivated,
      skipMail,
    });
  };

  it('sends the deactivation mail', async () => {
    const { context, mailContext } = setup();

    await deactivate(context);

    expect(mailContext.sendMail).toHaveBeenCalledTimes(1);
  });

  it('sends no mail with skipMail', async () => {
    const { context, mailContext } = setup();

    await deactivate(context, true);

    expect(mailContext.sendMail).not.toHaveBeenCalled();
  });
});

describe('MemberContext.updateRemoteSubscription', () => {
  it('names the payment provider that cannot change the subscription', async () => {
    const { context } = setup();

    await expect(
      context.updateRemoteSubscription({
        paymentProvider: { getName: async () => 'Payrexx Abo' } as never,
        input: { memberPlanID: 'plan-2' } as never,
        originalSubscription: { memberPlanID: 'plan-1' } as never,
      })
    ).rejects.toThrow(
      'It is not possible to update the subscription with payment provider "Payrexx Abo".'
    );
  });
});

describe('MemberContext.renewSubscriptionForUser', () => {
  const paidUntil = new Date('2026-12-31T00:00:00.000Z');
  const paidPeriod = {
    id: 'period-paid',
    startsAt: new Date('2026-01-01T00:00:00.000Z'),
    endsAt: paidUntil,
    invoiceID: 'invoice-paid',
  };
  const renewable = {
    id: 'subscription-1',
    userID: 'user-1',
    memberPlanID: 'plan-1',
    paymentMethodID: 'payment-method-1',
    paymentPeriodicity: PaymentPeriodicity.yearly,
    monthlyAmount: 1000,
    autoRenew: true,
    currency: 'CHF',
    paidUntil,
    deactivation: null,
    periods: [paidPeriod],
  };

  const renewSetup = () => {
    const prisma = {
      invoice: {
        findUnique: vi.fn(),
        create: vi
          .fn()
          .mockImplementation(async ({ data }: { data: object }) => ({
            id: 'invoice-next',
            ...data,
            items: [],
          })),
      },
      subscriptionPeriod: { create: vi.fn().mockResolvedValue({}) },
      user: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ id: 'user-1', email: 'reader@example.com' }),
      },
      memberPlan: {
        findUnique: vi.fn().mockResolvedValue({ id: 'plan-1', name: 'Plan' }),
      },
    };
    const context = new MemberContext({
      prisma: prisma as unknown as PrismaClient,
      paymentProviders: [],
      mailContext: {} as MailContext,
    });
    vi.spyOn(context, 'getActionsForSubscriptions').mockResolvedValue([
      { type: SubscriptionEvent.DEACTIVATION_UNPAID, daysAwayFromEnding: 5 },
    ] as never);

    return { context, prisma };
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-24T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the open invoice of the latest unpaid period without creating one', async () => {
    const { context, prisma } = renewSetup();
    const openInvoice = {
      id: 'invoice-open',
      paidAt: null,
      canceledAt: null,
      items: [],
    };
    prisma.invoice.findUnique.mockResolvedValue(openInvoice);

    const invoice = await context.renewSubscriptionForUser({
      subscription: {
        ...renewable,
        periods: [
          paidPeriod,
          {
            id: 'period-open',
            startsAt: new Date('2027-01-01T00:00:00.000Z'),
            endsAt: new Date('2027-12-31T00:00:00.000Z'),
            invoiceID: 'invoice-open',
          },
        ],
      } as never,
    });

    expect(invoice).toBe(openInvoice);
    expect(prisma.invoice.findUnique).toHaveBeenCalledWith({
      where: { id: 'invoice-open' },
      include: { items: true },
    });
    expect(prisma.invoice.create).not.toHaveBeenCalled();
    expect(prisma.subscriptionPeriod.create).not.toHaveBeenCalled();
  });

  it('creates the next period, starting the day after paidUntil, when every period is paid', async () => {
    const { context, prisma } = renewSetup();
    const nextStart = new Date('2027-01-01T00:00:00.000Z');

    const invoice = await context.renewSubscriptionForUser({
      subscription: renewable as never,
    });

    expect(invoice?.id).toBe('invoice-next');
    expect(prisma.invoice.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          subscriptionID: 'subscription-1',
          dueAt: nextStart,
          currency: 'CHF',
        }),
      })
    );
    expect(prisma.subscriptionPeriod.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        subscriptionId: 'subscription-1',
        startsAt: nextStart,
        amount: 12000,
        invoiceID: 'invoice-next',
      }),
    });
  });

  it('does not renew a deactivated subscription', async () => {
    const { context, prisma } = renewSetup();

    await expect(
      context.renewSubscriptionForUser({
        subscription: {
          ...renewable,
          deactivation: { date: paidUntil, reason: 'userSelfDeactivated' },
        } as never,
      })
    ).resolves.toBeNull();
    expect(prisma.invoice.create).not.toHaveBeenCalled();
  });
});
