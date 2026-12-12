import {
  PaymentPeriodicity,
  PrismaClient,
  SubscriptionDeactivationReason,
  SubscriptionEvent,
} from '@prisma/client';
import { MailContext } from '@wepublish/mail/api';

import { WEBHOOK_SENDER_PROPERTY } from '@wepublish/webhook/api';
import { MemberContext } from './member-context';

const subscription = {
  id: 'subscription-1',
  userID: 'user-1',
  memberPlanID: 'plan-1',
  paidUntil: null,
  startsAt: new Date('2026-10-01T00:00:00.000Z'),
  createdAt: new Date('2026-09-30T08:00:00.000Z'),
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

  // Nest sets the sender on the service it builds; here it is set by hand.
  const dispatch = vi.fn().mockResolvedValue(undefined);
  const withWebhooks = (hookPrisma: unknown = prisma) =>
    Object.assign(context, {
      [WEBHOOK_SENDER_PROPERTY]: { dispatch, prisma: hookPrisma },
    });

  return { context, mailContext, prisma, dispatch, withWebhooks };
};

const settle = () => new Promise(resolve => setImmediate(resolve));

const createInput = {
  userID: 'user-1',
  paymentMethodID: 'payment-method-1',
  paymentPeriodicity: PaymentPeriodicity.yearly,
  monthlyAmount: 1000,
  memberPlanID: 'plan-1',
  properties: [],
  autoRenew: true,
  extendable: true,
  origin: 'staff' as const,
};

describe('MemberContext webhooks', () => {
  it('reports a created subscription with where it came from', async () => {
    const { context, dispatch, withWebhooks } = setup();
    withWebhooks();

    await context.createSubscription({ ...createInput, origin: 'checkout' });
    await settle();

    expect(dispatch).toHaveBeenCalledExactlyOnceWith(
      'subscription.created',
      expect.objectContaining({
        subscriptionId: 'subscription-1',
        origin: 'checkout',
      }),
      { dedupeKey: 'subscription.created:subscription-1' }
    );
  });

  // Redeeming a gift code may still discard the subscription it created;
  // that caller reports it once it has settled.
  it('leaves the report to the caller when it passes no origin', async () => {
    const { context, dispatch, withWebhooks } = setup();
    withWebhooks();

    await context.createSubscription({ ...createInput, origin: null });
    await settle();

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('reports nothing for a subscription that could not get its first invoice', async () => {
    const { context, dispatch, withWebhooks } = setup();
    withWebhooks();
    vi.mocked(context.renewSubscriptionForUser).mockResolvedValue(null);

    await expect(context.createSubscription(createInput)).rejects.toThrow();
    await settle();

    expect(dispatch).not.toHaveBeenCalled();
  });

  // An import brings in what happened elsewhere; a receiver must not treat
  // thousands of migrated subscriptions as new ones.
  it('never reports an imported subscription as created', async () => {
    const { context, dispatch, withWebhooks } = setup();
    withWebhooks();

    await context.importSubscription({
      ...createInput,
      startsAt: new Date('2099-01-01T00:00:00Z'),
      skipMail: true,
    });
    await settle();

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('reports the cancellation it recorded', async () => {
    const { context, dispatch, withWebhooks } = setup();
    const state = (deactivation: object | null) => ({
      id: 'subscription-1',
      userID: 'user-1',
      memberPlanID: 'plan-1',
      deactivation,
      replacedBy: [],
    });
    withWebhooks({
      subscription: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce(state(null))
          .mockResolvedValue(
            state({
              id: 'deactivation-1',
              date: new Date('2026-12-31T00:00:00.000Z'),
              reason: 'userSelfDeactivated',
            })
          ),
      },
    });
    vi.spyOn(context, 'cancelRemoteSubscription').mockResolvedValue(
      undefined as never
    );
    vi.spyOn(context, 'cancelInvoicesForSubscription').mockResolvedValue(
      undefined as never
    );

    await context.deactivateSubscription({
      subscription: subscription as never,
      deactivationReason: SubscriptionDeactivationReason.userSelfDeactivated,
      skipMail: true,
    });
    await settle();

    expect(dispatch).toHaveBeenCalledExactlyOnceWith(
      'subscription.cancelled',
      expect.objectContaining({
        subscriptionId: 'subscription-1',
        reason: 'userSelfDeactivated',
      }),
      {
        dedupeKey: 'subscription.cancelled:deactivation-1:userSelfDeactivated',
      }
    );
  });
});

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
    const from = new Date('2026-11-14T00:00:00.000Z');

    await context.createSubscription({
      ...createInput,
      firstPrintIssueFrom: from,
    });

    expect(prisma.subscription.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ firstPrintIssueFrom: from }),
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
