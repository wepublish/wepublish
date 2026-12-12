import {
  Currency,
  PaymentPeriodicity,
  PaymentMethodChangeKind,
  PaymentMethodChangeState,
  PrismaClient,
  SubscriptionDeactivationReason,
  SubscriptionEvent,
} from '@prisma/client';
import nock from 'nock';
import { Test, TestingModule } from '@nestjs/testing';

import { InvoicePaidNotifier, PaymentsModule } from '@wepublish/payment/api';
import { NamespacedCacheTestingModule } from '@wepublish/kv-ttl-cache/api/testing';
import { add, sub } from 'date-fns';
import { Action } from '../subscription-event-dictionary/subscription-event-dictionary.type';
import { SubscriptionFlowService } from '../subscription-flow/subscription-flow.service';
import {
  registerMailsModule,
  registerPaymentMethodModule,
} from '../testing/module-registrars';
import { SubscriptionService } from './subscription.service';
import { WEBHOOK_SENDER_PROPERTY } from '@wepublish/webhook/api';
import type { Mock } from 'vitest';
import { FeaturesService } from '@wepublish/features/api';

const { loggerError } = vi.hoisted(() => ({ loggerError: vi.fn() }));

vi.mock('@wepublish/utils/api', async importOriginal => {
  const original =
    await importOriginal<typeof import('@wepublish/utils/api')>();

  return {
    ...original,
    logger: (name: string) => {
      const log = original.logger(name);

      return {
        ...log,
        error: (...args: unknown[]) => {
          loggerError(...args);
        },
        warn: log.warn.bind(log),
        info: log.info.bind(log),
      };
    },
  };
});

/** What `PaymentsService.applyIntentState` does, for a mocked service. */
const applyIntentState = (
  provider: { updatePaymentWithIntentState: (props: unknown) => unknown },
  props: unknown
) => provider.updatePaymentWithIntentState(props);

describe('SubscriptionPaymentsService', () => {
  let subscriptionService: SubscriptionService;
  let prismaMock: {
    subscription: {
      [method in keyof PrismaClient['subscription']]?: Mock;
    };
    invoice: { [method in keyof PrismaClient['invoice']]?: Mock };
    subscriptionPeriod: {
      [method in keyof PrismaClient['subscriptionPeriod']]?: Mock;
    };
    payment: { [method in keyof PrismaClient['payment']]?: Mock };
    subscriptionDeactivation: {
      [method in keyof PrismaClient['subscriptionDeactivation']]?: Mock;
    };
  };

  const mockMemberPlan = {
    id: 'plan-1',
    name: 'memberplan',
    slug: 'memberplan',
    description: 'Test Plan',
    active: true,
    currency: Currency.CHF,
    createdAt: new Date(),
    modifiedAt: new Date(),
  };

  const mockUser = {
    id: 'user-1',
    email: 'test@wepublish.com',
    name: 'user',
    password: 'xxx',
    active: true,
    emailVerifiedAt: new Date(),
    createdAt: new Date(),
    modifiedAt: new Date(),
    roleIDs: [],
    properties: [],
    birthday: null,
    flair: null,
    userImageID: null,
    firstName: null,
    lastLogin: null,
  };

  beforeEach(async () => {
    await nock.disableNetConnect();

    prismaMock = {
      subscription: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
        deleteMany: vi.fn(),
      },
      invoice: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      subscriptionPeriod: {
        create: vi.fn(),
      },
      payment: {
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn(),
      },
      subscriptionDeactivation: {
        create: vi.fn(),
      },
    } as any;
    (prismaMock as any).$transaction = vi
      .fn()
      .mockImplementation(async (operations: any) => {
        return await Promise.all(operations);
      });

    const module: TestingModule = await Test.createTestingModule({
      imports: [
        NamespacedCacheTestingModule.forRoot(),
        registerMailsModule(),
        registerPaymentMethodModule(),
        PaymentsModule,
      ],
      providers: [
        SubscriptionFlowService,
        {
          provide: FeaturesService,
          useValue: { isEnabled: async () => false },
        },
        SubscriptionService,
        {
          provide: PrismaClient,
          useValue: prismaMock,
        },
        {
          provide: InvoicePaidNotifier,
          useValue: { notify: vi.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    subscriptionService = module.get<SubscriptionService>(SubscriptionService);
  });

  afterEach(async () => {
    await nock.cleanAll();
    await nock.enableNetConnect();
  });

  it('get subscriptions for invoice creation', async () => {
    const mockSubscriptions = [
      {
        id: 'sub-1',
        paidUntil: add(new Date(), { days: 1 }),
        autoRenew: true,
        deactivation: null,
        currency: Currency.CHF,
        periods: [
          {
            startsAt: add(new Date(), { days: 1 }),
            endsAt: add(new Date(), { years: 1 }),
            paymentPeriodicity: PaymentPeriodicity.yearly,
            amount: 22,
          },
        ],
      },
    ];

    prismaMock.subscription.findMany!.mockResolvedValue(mockSubscriptions);

    const subscriptionsToExtend =
      await subscriptionService.getActiveSubscriptionsWithoutInvoice(
        new Date(),
        add(new Date(), { days: 200 })
      );
    expect(subscriptionsToExtend.length).toEqual(1);
    expect(prismaMock.subscription.findMany).toHaveBeenCalled();
  });

  it('invoices to charge', async () => {
    const mockInvoices = [
      {
        id: 'invoice-1',
        dueAt: sub(new Date(), { days: 1 }),
        paidAt: null,
        canceledAt: null,
        subscription: {
          confirmed: true,
        },
      },
      {
        id: 'invoice-2',
        dueAt: add(new Date(), { seconds: 10 }),
        paidAt: null,
        canceledAt: null,
        subscription: {
          confirmed: true,
        },
      },
    ];

    prismaMock.invoice.findMany!.mockResolvedValue(mockInvoices);

    const invoicesToCharge = await subscriptionService.findUnpaidDueInvoices(
      new Date()
    );
    expect(invoicesToCharge.length).toEqual(2);
    expect(prismaMock.invoice.findMany).toHaveBeenCalled();
  });

  it('does not re-charge an invoice whose in-flight payment is still within the grace period, but does once it goes stale', async () => {
    const runDate = new Date('2026-06-15');
    prismaMock.invoice.findMany!.mockResolvedValue([
      {
        id: 'fresh-in-flight',
        subscription: { confirmed: true, paymentMethod: { gracePeriod: 14 } },
      },
      {
        id: 'stale-in-flight',
        subscription: { confirmed: true, paymentMethod: { gracePeriod: 14 } },
      },
      {
        id: 'no-in-flight',
        subscription: { confirmed: true, paymentMethod: { gracePeriod: 14 } },
      },
    ]);
    prismaMock.payment.findMany!.mockResolvedValue([
      { invoiceID: 'fresh-in-flight', createdAt: new Date('2026-06-14') },
      { invoiceID: 'stale-in-flight', createdAt: new Date('2026-05-01') },
    ]);

    const result = await subscriptionService.findUnpaidDueInvoices(runDate);

    expect(result.map(invoice => invoice.id)).toEqual([
      'stale-in-flight',
      'no-in-flight',
    ]);
  });

  it('skips unconfirmed invoices', async () => {
    const mockInvoices = [
      {
        id: 'invoice-1',
        dueAt: sub(new Date(), { days: 1 }),
        paidAt: null,
        canceledAt: null,
        subscription: {
          confirmed: true,
        },
      },
      {
        id: 'invoice-2',
        dueAt: sub(new Date(), { days: 1 }),
        paidAt: null,
        canceledAt: null,
        subscription: {
          confirmed: false,
        },
      },
    ];

    prismaMock.invoice.findMany!.mockResolvedValue(
      mockInvoices.filter(inv => inv.subscription.confirmed)
    );

    const invoicesToCharge = await subscriptionService.findUnpaidDueInvoices(
      new Date()
    );
    expect(invoicesToCharge.length).toEqual(1);
    expect(prismaMock.invoice.findMany).toHaveBeenCalled();
  });

  it('does not charge invoices a reader is paying with a new payment method', async () => {
    prismaMock.invoice.findMany!.mockResolvedValue([]);

    await subscriptionService.findUnpaidDueInvoices(new Date());

    expect(prismaMock.invoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          subscription: {
            confirmed: true,
            paymentMethodChanges: {
              none: {
                state: PaymentMethodChangeState.pending,
                kind: PaymentMethodChangeKind.invoicePayment,
              },
            },
          },
        }),
      })
    );
  });

  it('skips invoices without subscription', async () => {
    const mockInvoices = [
      {
        id: 'invoice-1',
        dueAt: sub(new Date(), { days: 1 }),
        paidAt: null,
        canceledAt: null,
        subscriptionID: 'sub-1',
        subscription: {
          confirmed: true,
        },
      },
    ];

    prismaMock.invoice.findMany!.mockResolvedValue(mockInvoices);

    const invoicesToCharge = await subscriptionService.findUnpaidDueInvoices(
      new Date()
    );
    expect(invoicesToCharge.length).toEqual(1);
    expect(invoicesToCharge[0].id).toEqual('invoice-1');
    expect(prismaMock.invoice.findMany).toHaveBeenCalled();
  });

  it('invoices of subscriptions to deactivate', async () => {
    const mockInvoices = [
      {
        id: 'invoice-1',
        scheduledDeactivationAt: sub(new Date(), { days: 1 }),
        paidAt: null,
        canceledAt: null,
      },
    ];

    prismaMock.invoice.findMany!.mockResolvedValue(mockInvoices);

    const invoicesToDeactivate =
      await subscriptionService.findUnpaidScheduledForDeactivationInvoices(
        new Date()
      );
    expect(invoicesToDeactivate.length).toEqual(1);
    expect(prismaMock.invoice.findMany).toHaveBeenCalled();
  });

  it('does not deactivate an invoice whose in-flight payment is still within the grace period, but does once it goes stale', async () => {
    const runDate = new Date('2026-06-15');
    prismaMock.invoice.findMany!.mockResolvedValue([
      {
        id: 'fresh-in-flight',
        subscription: { paymentMethod: { gracePeriod: 14 } },
      },
      {
        id: 'stale-in-flight',
        subscription: { paymentMethod: { gracePeriod: 14 } },
      },
    ]);
    prismaMock.payment.findMany!.mockResolvedValue([
      { invoiceID: 'fresh-in-flight', createdAt: new Date('2026-06-10') },
      { invoiceID: 'stale-in-flight', createdAt: new Date('2026-05-01') },
    ]);

    const result =
      await subscriptionService.findUnpaidScheduledForDeactivationInvoices(
        runDate
      );

    expect(result.map(invoice => invoice.id)).toEqual(['stale-in-flight']);
  });

  it('invoice creation yearly', async () => {
    const paidUntil = add(new Date(), { days: 14 });
    const deactivationDate = add(paidUntil, { days: 10 });

    const mockSubscription = {
      id: 'sub-1',
      monthlyAmount: 10,
      paymentPeriodicity: PaymentPeriodicity.yearly,
      paidUntil,
      startsAt: sub(paidUntil, { years: 3, days: -1 }),
      periods: [],
      memberPlan: mockMemberPlan,
      user: mockUser,
    };

    const mockInvoice = {
      id: 'invoice-1',
      dueAt: paidUntil,
      scheduledDeactivationAt: deactivationDate,
    };

    const mockPeriod = {
      id: 'period-1',
      startsAt: add(paidUntil, { days: 1 }),
      endsAt: add(paidUntil, { years: 1 }),
      amount: 120,
      paymentPeriodicity: PaymentPeriodicity.yearly,
    };

    prismaMock.invoice.create!.mockResolvedValue(mockInvoice);
    prismaMock.subscriptionPeriod.create!.mockResolvedValue(mockPeriod);

    await subscriptionService.createInvoice(
      mockSubscription as any,
      deactivationDate
    );

    expect(prismaMock.invoice.create).toHaveBeenCalled();
    expect(prismaMock.invoice.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          subscriptionPeriods: expect.objectContaining({
            create: expect.any(Object),
          }),
        }),
      })
    );
  });

  it('invoice creation yearly with fractional monthly amount charges the exact period total', async () => {
    const paidUntil = add(new Date(), { days: 14 });
    const deactivationDate = add(paidUntil, { days: 10 });

    const mockSubscription = {
      id: 'sub-1',
      monthlyAmount: 50000 / 12,
      paymentPeriodicity: PaymentPeriodicity.yearly,
      paidUntil,
      startsAt: sub(paidUntil, { years: 3, days: -1 }),
      periods: [],
      memberPlan: mockMemberPlan,
      user: mockUser,
    };

    prismaMock.invoice.create!.mockResolvedValue({
      id: 'invoice-1',
      dueAt: paidUntil,
      scheduledDeactivationAt: deactivationDate,
    });

    await subscriptionService.createInvoice(
      mockSubscription as any,
      deactivationDate
    );

    expect(prismaMock.invoice.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          items: expect.objectContaining({
            create: expect.objectContaining({
              amount: 50000,
            }),
          }),
          subscriptionPeriods: expect.objectContaining({
            create: expect.objectContaining({
              amount: 50000,
            }),
          }),
        }),
      })
    );
  });

  it('mark Invoice as paid (renewal)', async () => {
    const paidUntil = add(new Date(), { days: 5 });
    const mockSubscription = {
      id: 'sub-1',
      paidUntil,
      createdAt: sub(new Date(), { years: 1, days: 4 }),
      paymentPeriodicity: PaymentPeriodicity.yearly,
    };

    const mockInvoice = {
      id: 'invoice-1',
      paidAt: null,
      subscriptionID: 'sub-1',
      subscription: mockSubscription,
    };

    const updatedInvoice = {
      ...mockInvoice,
      paidAt: new Date(),
      subscription: {
        ...mockSubscription,
        paidUntil: add(paidUntil, { years: 1 }),
      },
    };

    prismaMock.invoice.findUnique!.mockResolvedValue(updatedInvoice);
    prismaMock.subscription.update!.mockResolvedValue(
      updatedInvoice.subscription
    );

    await subscriptionService.markInvoiceAsPaid(mockInvoice as any);

    expect(prismaMock.subscription.update).toHaveBeenCalled();
  });

  it('deactivate subscription', async () => {
    const mockSubscription = {
      id: 'sub-1',
      deactivation: null,
    };

    const mockInvoice = {
      id: 'invoice-1',
      canceledAt: null,
      subscriptionID: 'sub-1',
      subscription: mockSubscription,
    };

    const mockDeactivation = {
      id: 'deact-1',
      reason: SubscriptionDeactivationReason.invoiceNotPaid,
      date: new Date(),
    };

    prismaMock.subscriptionDeactivation.create!.mockResolvedValue(
      mockDeactivation
    );

    await subscriptionService.deactivateSubscription(mockInvoice as any);

    expect(prismaMock.subscriptionDeactivation.create).toHaveBeenCalled();
  });

  describe('webhooks', () => {
    const settle = () => new Promise(resolve => setImmediate(resolve));
    const withWebhooks = (prisma: unknown) => {
      const dispatch = vi.fn().mockResolvedValue(undefined);
      Object.assign(subscriptionService, {
        [WEBHOOK_SENDER_PROPERTY]: { dispatch, prisma },
      });

      return dispatch;
    };

    it('reports the subscription it deactivated as unpaid as cancelled', async () => {
      const state = (deactivation: object | null) => ({
        id: 'sub-1',
        userID: 'user-1',
        memberPlanID: 'plan-1',
        deactivation,
        replacedBy: [],
      });
      const dispatch = withWebhooks({
        subscription: {
          findUnique: vi
            .fn()
            .mockResolvedValueOnce(state(null))
            .mockResolvedValue(
              state({
                id: 'deact-1',
                reason: SubscriptionDeactivationReason.invoiceNotPaid,
                date: new Date('2026-12-08T10:00:00.000Z'),
              })
            ),
        },
      });

      await subscriptionService.deactivateSubscription({
        id: 'invoice-1',
        subscriptionID: 'sub-1',
        subscription: { id: 'sub-1', startsAt: new Date() },
      } as any);
      await settle();

      expect(dispatch).toHaveBeenCalledExactlyOnceWith(
        'subscription.cancelled',
        expect.objectContaining({
          subscriptionId: 'sub-1',
          reason: 'invoiceNotPaid',
        }),
        { dedupeKey: 'subscription.cancelled:deact-1:invoiceNotPaid' }
      );
    });

    // The caller only notifies when a renewal mail is configured; the
    // webhooks for the payment do not depend on a mail.
    it('reports an invoice it marked as paid', async () => {
      const dispatch = withWebhooks({
        invoice: {
          findUnique: vi.fn(async () => ({
            id: 'invoice-1',
            paidAt: new Date('2026-12-08T10:00:00.000Z'),
            canceledAt: null,
            userID: 'user-1',
            subscription: null,
            subscriptionPeriods: [],
          })),
        },
      });

      await subscriptionService.markInvoiceAsPaid({
        id: 'invoice-1',
        subscription: {
          id: 'sub-1',
          createdAt: new Date(),
          paymentPeriodicity: PaymentPeriodicity.yearly,
        },
      } as any);
      await settle();

      expect(dispatch).toHaveBeenCalledExactlyOnceWith(
        'invoice.paid',
        expect.objectContaining({ invoiceId: 'invoice-1' }),
        { dedupeKey: 'invoice.paid:invoice-1' }
      );
    });
  });

  it('Charge invoice: Payment invalid payment provider', async () => {
    const mockInvoice = {
      id: 'invoice-1',
      subscription: {
        paymentMethod: {
          paymentProviderID: 'invalid',
        },
      },
    };

    const actions: Action[] = [];

    try {
      await subscriptionService.chargeInvoice(mockInvoice as any, actions);
      throw Error('This execution should fail!');
    } catch (e) {
      expect((e as Error).toString()).toEqual(
        'NotFoundException: Payment Provider invalid not found!'
      );
    }
  });

  it('Charge invoice: No offsession payment provider', async () => {
    const mockInvoice = {
      id: 'invoice-1',
      subscription: {
        paymentMethod: {
          paymentProviderID: 'payrexx',
        },
      },
    };

    const actions: Action[] = [];

    const answer = await subscriptionService.chargeInvoice(
      mockInvoice as any,
      actions
    );
    expect(answer.action).toBeUndefined();
    expect(answer.errorCode).toEqual('');
  });

  it('Get period start and and if no previous period exist', async () => {
    const res = await subscriptionService['getNextPeriod'](
      [],
      PaymentPeriodicity.monthly
    );
    expect(res.startsAt.getTime()).toBeGreaterThanOrEqual(
      add(new Date(), { minutes: -2, days: 1 }).getTime()
    );
    expect(res.startsAt.getTime()).toBeLessThanOrEqual(
      add(new Date(), { days: 1 }).getTime()
    );
    expect(res.endsAt.getTime()).toBeGreaterThanOrEqual(
      add(new Date(), { minutes: -2, months: 1 }).getTime()
    );
    expect(res.endsAt.getTime()).toBeLessThanOrEqual(
      add(new Date(), { months: 1 }).getTime()
    );
  });

  it('Offsession payment with canceled or already paid invoice', async () => {
    const date = new Date();
    try {
      await subscriptionService['offSessionPayment'](
        { canceledAt: date, paidAt: null } as any,
        {} as any,
        {} as any
      );
      throw Error('This execution should fail!');
    } catch (e) {
      expect((e as Error).toString()).toEqual(
        `BadRequestException: Can not renew canceled invoice for subscription undefined`
      );
    }
    try {
      await subscriptionService['offSessionPayment'](
        { canceledAt: null, paidAt: date } as any,
        {} as any,
        {} as any
      );
      throw Error('This execution should fail!');
    } catch (e) {
      expect((e as Error).toString()).toEqual(
        `BadRequestException: Can not renew paid invoice for subscription undefined`
      );
    }
  });

  it('Offsession payment invoice without subscription', async () => {
    try {
      const event: Action = {
        type: SubscriptionEvent.RENEWAL_SUCCESS,
        daysAwayFromEnding: 1,
        mailTemplateId: null,
      };
      await subscriptionService['offSessionPayment'](
        { canceledAt: null, paidAt: null } as any,
        {} as any,
        [event]
      );
      throw Error('This execution should fail!');
    } catch (e) {
      expect((e as Error).toString()).toEqual(
        'NotFoundException: Subscription not found!'
      );
    }
  });

  it('checkInvoiceState skips a payment without throwing when its payment provider cannot be resolved', async () => {
    const mockInvoice = {
      id: 'invoice-1',
      subscription: {
        paymentMethod: { paymentProviderID: 'payrexx' },
        memberPlan: {},
        user: { paymentProviderCustomers: [] },
      },
      items: [],
      subscriptionPeriods: [],
    };

    const findPaymentProviderByPaymentMethodeId = vi
      .fn()
      .mockResolvedValue(undefined);
    const paymentsService = {
      applyIntentState,
      findByInvoiceId: vi
        .fn()
        .mockResolvedValue([
          { id: 'pay-1', intentID: 'intent-1', paymentMethodID: 'unknown' },
        ]),
      findPaymentProviderByPaymentMethodeId,
    };
    const subscriptionService = new SubscriptionService(
      prismaMock as any,
      paymentsService as any,
      { notify: vi.fn().mockResolvedValue(undefined) } as any
    );

    await expect(
      subscriptionService.checkInvoiceState(mockInvoice as any)
    ).resolves.toBeUndefined();

    expect(findPaymentProviderByPaymentMethodeId).toHaveBeenCalledWith(
      'unknown'
    );
  });

  it("checkInvoiceState resolves the payment provider from each payment's own payment method", async () => {
    const mockInvoice = {
      id: 'invoice-1',
      subscription: {
        paymentMethod: { paymentProviderID: 'payrexx' },
        memberPlan: {},
        user: { paymentProviderCustomers: [] },
      },
      items: [],
      subscriptionPeriods: [],
    };

    const mockPayments = [
      { id: 'pay-1', intentID: 'pi_stripe', paymentMethodID: 'stripe-method' },
      { id: 'pay-2', intentID: null, paymentMethodID: 'payrexx-method' },
      { id: 'pay-3', intentID: '35123953', paymentMethodID: 'payrexx-method' },
    ];

    const stripeProvider = {
      checkIntentStatus: vi.fn().mockResolvedValue('stripe-state'),
      updatePaymentWithIntentState: vi.fn(),
      getName: () => 'stripe',
    };
    const payrexxProvider = {
      checkIntentStatus: vi.fn().mockResolvedValue('payrexx-state'),
      updatePaymentWithIntentState: vi.fn(),
      getName: () => 'payrexx',
    };
    const findPaymentProviderByPaymentMethodeId = vi.fn(
      async (paymentMethodID: string) =>
        paymentMethodID === 'stripe-method' ? stripeProvider : payrexxProvider
    );
    const paymentsService = {
      applyIntentState,
      findByInvoiceId: vi.fn().mockResolvedValue(mockPayments),
      findPaymentProviderByPaymentMethodeId,
    };
    const subscriptionService = new SubscriptionService(
      prismaMock as any,
      paymentsService as any,
      { notify: vi.fn().mockResolvedValue(undefined) } as any
    );

    await subscriptionService.checkInvoiceState(mockInvoice as any);

    expect(findPaymentProviderByPaymentMethodeId).toHaveBeenCalledWith(
      'stripe-method'
    );
    expect(findPaymentProviderByPaymentMethodeId).toHaveBeenCalledWith(
      'payrexx-method'
    );
    expect(stripeProvider.checkIntentStatus).toHaveBeenCalledWith({
      intentID: 'pi_stripe',
      paymentID: 'pay-1',
    });
    expect(payrexxProvider.checkIntentStatus).toHaveBeenCalledWith({
      intentID: '35123953',
      paymentID: 'pay-3',
    });
    expect(stripeProvider.updatePaymentWithIntentState).toHaveBeenCalledWith({
      intentState: 'stripe-state',
    });
    expect(payrexxProvider.updatePaymentWithIntentState).toHaveBeenCalledWith({
      intentState: 'payrexx-state',
    });
  });

  it('checkInvoiceState should skip payments without intentID', async () => {
    const mockInvoice = {
      id: 'invoice-1',
      subscription: {
        paymentMethod: { paymentProviderID: 'payrexx' },
        memberPlan: {},
        user: { paymentProviderCustomers: [] },
      },
      items: [],
      subscriptionPeriods: [],
    };

    const mockPayments = [
      { id: 'pay-1', intentID: null, paymentMethodID: 'payrexx-method' },
      { id: 'pay-2', intentID: undefined, paymentMethodID: 'payrexx-method' },
    ];

    const findPaymentProviderByPaymentMethodeId = vi.fn();
    const paymentsService = {
      applyIntentState,
      findByInvoiceId: vi.fn().mockResolvedValue(mockPayments),
      findPaymentProviderByPaymentMethodeId,
    };
    const subscriptionService = new SubscriptionService(
      prismaMock as any,
      paymentsService as any,
      { notify: vi.fn().mockResolvedValue(undefined) } as any
    );

    await subscriptionService.checkInvoiceState(mockInvoice as any);

    expect(findPaymentProviderByPaymentMethodeId).not.toHaveBeenCalled();
  });

  it('checkInvoiceState skips updating the payment when checkIntentStatus returns null', async () => {
    const mockInvoice = {
      id: 'invoice-1',
      subscription: {
        paymentMethod: { paymentProviderID: 'payrexx' },
        memberPlan: {},
        user: { paymentProviderCustomers: [] },
      },
      items: [],
      subscriptionPeriods: [],
    };

    const checkIntentStatus = vi.fn().mockResolvedValue(null);
    const updatePaymentWithIntentState = vi.fn();
    const paymentProvider = {
      checkIntentStatus,
      updatePaymentWithIntentState,
      getName: () => 'payrexx',
    };
    const paymentsService = {
      applyIntentState,
      findByInvoiceId: vi.fn().mockResolvedValue([
        {
          id: 'pay-1',
          intentID: 'intent-1',
          paymentMethodID: 'payrexx-method',
        },
      ]),
      findPaymentProviderByPaymentMethodeId: vi
        .fn()
        .mockResolvedValue(paymentProvider),
    };
    const subscriptionService = new SubscriptionService(
      prismaMock as any,
      paymentsService as any,
      { notify: vi.fn().mockResolvedValue(undefined) } as any
    );

    await subscriptionService.checkInvoiceState(mockInvoice as any);

    expect(checkIntentStatus).toHaveBeenCalledTimes(1);
    expect(updatePaymentWithIntentState).not.toHaveBeenCalled();
  });

  it('checkInvoiceState continues with the remaining payments when one payment check throws', async () => {
    const mockInvoice = {
      id: 'invoice-1',
      subscription: {
        paymentMethod: { paymentProviderID: 'payrexx' },
        memberPlan: {},
        user: { paymentProviderCustomers: [] },
      },
      items: [],
      subscriptionPeriods: [],
    };

    const mockPayments = [
      { id: 'pay-1', intentID: 'pi_bad', paymentMethodID: 'payrexx-method' },
      { id: 'pay-2', intentID: '35123953', paymentMethodID: 'payrexx-method' },
    ];

    const checkIntentStatus = vi
      .fn()
      .mockRejectedValueOnce(
        new Error(
          'Payrexx request has error status with message: An error occurred: No Gateway found with id 0'
        )
      )
      .mockResolvedValueOnce('payrexx-state');
    const updatePaymentWithIntentState = vi.fn();
    const paymentProvider = {
      checkIntentStatus,
      updatePaymentWithIntentState,
      getName: () => 'payrexx',
    };
    const paymentsService = {
      applyIntentState,
      findByInvoiceId: vi.fn().mockResolvedValue(mockPayments),
      findPaymentProviderByPaymentMethodeId: vi
        .fn()
        .mockResolvedValue(paymentProvider),
    };
    const subscriptionService = new SubscriptionService(
      prismaMock as any,
      paymentsService as any,
      { notify: vi.fn().mockResolvedValue(undefined) } as any
    );

    await expect(
      subscriptionService.checkInvoiceState(mockInvoice as any)
    ).resolves.toBeUndefined();

    expect(checkIntentStatus).toHaveBeenCalledTimes(2);
    expect(updatePaymentWithIntentState).toHaveBeenCalledTimes(1);
    expect(updatePaymentWithIntentState).toHaveBeenCalledWith({
      intentState: 'payrexx-state',
    });
  });

  it('checkInvoiceState logs readably why a payment check failed', async () => {
    const paymentProvider = {
      checkIntentStatus: vi
        .fn()
        .mockRejectedValue({ code: 401, message: { message: 'Unauthorized' } }),
      updatePaymentWithIntentState: vi.fn(),
    };
    const subscriptionService = new SubscriptionService(
      prismaMock as never,
      {
        findByInvoiceId: vi
          .fn()
          .mockResolvedValue([
            { id: 'pay-1', intentID: 'pi_1', paymentMethodID: 'bexio-method' },
          ]),
        findPaymentProviderByPaymentMethodeId: vi
          .fn()
          .mockResolvedValue(paymentProvider),
      } as never,
      { notify: vi.fn().mockResolvedValue(undefined) } as never
    );

    await subscriptionService.checkInvoiceState({
      id: 'invoice-1',
      subscription: {},
    } as never);

    expect(loggerError).toHaveBeenCalledWith(
      expect.any(String),
      'pay-1',
      'pi_1',
      'bexio-method',
      '401 Unauthorized'
    );
  });

  it('keeps and logs readably why charging an invoice failed, but sends the customer only a code', async () => {
    prismaMock.payment.create = vi.fn().mockResolvedValue({
      id: 'pay-1',
      paymentMethodID: 'bexio-method',
      invoiceID: 'invoice-1',
    });
    prismaMock.payment.update = vi.fn();
    const paymentProvider = {
      createIntent: vi
        .fn()
        .mockRejectedValue({ code: 401, message: { message: 'Unauthorized' } }),
    };

    const status = await subscriptionService['offSessionPayment'](
      {
        id: 'invoice-1',
        paidAt: null,
        canceledAt: null,
        currency: Currency.CHF,
        subscription: {
          id: 'sub-1',
          memberPlan: mockMemberPlan,
          paymentMethod: { id: 'bexio-method', paymentProviderID: 'bexio' },
          user: {
            ...mockUser,
            paymentProviderCustomers: [
              { paymentProviderID: 'bexio', customerID: 'cus-1' },
            ],
          },
        },
      } as never,
      paymentProvider as never,
      []
    );

    expect(prismaMock.payment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          paymentData: JSON.stringify({ error: '401 Unauthorized' }),
        }),
      })
    );
    expect(loggerError).toHaveBeenCalledWith(
      expect.any(String),
      'invoice-1',
      'pay-1',
      '401 Unauthorized'
    );
    expect(status.errorCode).toBe('payment-provider-error');
  });

  describe('off-session charge the provider has not settled yet', () => {
    const renewalFailed: Action = {
      type: SubscriptionEvent.RENEWAL_FAILED,
      daysAwayFromEnding: null,
      mailTemplateId: 'failed-template',
    };

    const charge = (intent: object) => {
      prismaMock.payment.create = vi.fn().mockResolvedValue({
        id: 'pay-1',
        paymentMethodID: 'mollie-method',
        invoiceID: 'invoice-1',
      });
      prismaMock.payment.update = vi.fn();

      return subscriptionService['offSessionPayment'](
        {
          id: 'invoice-1',
          paidAt: null,
          canceledAt: null,
          currency: Currency.CHF,
          subscription: {
            id: 'sub-1',
            memberPlan: mockMemberPlan,
            paymentMethod: {
              id: 'mollie-method',
              paymentProviderID: 'mollie',
            },
            user: {
              ...mockUser,
              paymentProviderCustomers: [
                { paymentProviderID: 'mollie', customerID: 'cst_1' },
              ],
            },
          },
        } as never,
        {
          createIntent: vi.fn().mockResolvedValue({
            intentID: 'tr_1',
            intentSecret: '',
            intentData: '{}',
            ...intent,
          }),
        } as never,
        [renewalFailed]
      );
    };

    it('sends no mail while the provider only has to confirm the charge', async () => {
      const status = await charge({
        state: 'processing',
        awaitsConfirmation: true,
      });

      expect(status.action).toBeUndefined();
      expect(prismaMock.invoice.update).not.toHaveBeenCalled();
    });

    it('still sends renewal failed when the reader has to complete a checkout', async () => {
      const status = await charge({
        state: 'processing',
        intentSecret: 'https://checkout',
      });

      expect(status.action).toBe(renewalFailed);
      expect(status.errorCode).toBe('user-action-required');
    });
  });

  it('checkInvoiceState notifies that the invoice is paid after checking its payments', async () => {
    const mockInvoice = {
      id: 'invoice-1',
      subscription: {
        paymentMethod: { paymentProviderID: 'payrexx' },
        memberPlan: {},
        user: { paymentProviderCustomers: [] },
      },
      items: [],
      subscriptionPeriods: [],
    };

    const paymentsService = {
      applyIntentState,
      findByInvoiceId: vi.fn().mockResolvedValue([]),
      findPaymentProviderByPaymentMethodeId: vi.fn(),
    };
    const invoicePaidNotifier = {
      notify: vi.fn().mockResolvedValue(undefined),
    };
    const subscriptionService = new SubscriptionService(
      prismaMock as any,
      paymentsService as any,
      invoicePaidNotifier as any
    );

    await subscriptionService.checkInvoiceState(mockInvoice as any);

    expect(invoicePaidNotifier.notify).toHaveBeenCalledWith('invoice-1');
  });
});
