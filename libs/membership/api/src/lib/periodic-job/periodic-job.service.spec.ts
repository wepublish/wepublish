import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  Currency,
  MailChannel,
  MailLogState,
  PaymentPeriodicity,
  PaymentState,
  SubscriptionDeactivationReason,
  SubscriptionEvent,
  User,
} from '@prisma/client';
import { PrismaClient } from '@prisma/client';
import { add, set, startOfDay, sub } from 'date-fns';
import { Action } from '../subscription-event-dictionary/subscription-event-dictionary.type';
import { SubscriptionService } from './subscription.service';
import {
  isPeriodicJobRunning,
  PeriodicJobService,
} from './periodic-job.service';
import { InvoiceDeliveryService } from './invoice-delivery.service';
import { InvoicePaidNotifier, PaymentsService } from '@wepublish/payment/api';
import { PaymentMethodChangeService } from '../payment-method-change/payment-method-change.service';
import { DistributedLocks, type LockResult } from '@wepublish/dragonfly/api';
import type { Mock } from 'vitest';
import { WEBHOOK_SENDER_PROPERTY } from '@wepublish/webhook/api';
import {
  MailContext,
  MailProviderError,
  MailAttachmentError,
  MailProviderRecipientError,
} from '@wepublish/mail/api';

const createMockPrisma = () => ({
  mailTemplate: {
    findUnique: vi.fn().mockResolvedValue(null),
  },
  mailTemplateVariant: {
    findUnique: vi.fn().mockResolvedValue(null),
  },
  subscriptionFlow: {
    findMany: vi.fn().mockResolvedValue([
      {
        id: 'default-flow',
        default: true,
        memberPlanId: null,
        autoRenewal: [],
        legacy: [true, false],
        periodicities: [],
        paymentMethods: [],
        intervals: [
          {
            id: 'interval-subscribe',
            event: SubscriptionEvent.SUBSCRIBE,
            daysAwayFromEnding: null,
            mailTemplate: {
              id: 'mt-1',
            },
          },
          {
            id: 'interval-renewal-success',
            event: SubscriptionEvent.RENEWAL_SUCCESS,
            daysAwayFromEnding: null,
            mailTemplate: {
              id: 'mt-2',
            },
          },
          {
            id: 'interval-renewal-failed',
            event: SubscriptionEvent.RENEWAL_FAILED,
            daysAwayFromEnding: null,
            mailTemplate: {
              id: 'mt-3',
            },
          },
          {
            id: 'interval-invoice-creation',
            event: SubscriptionEvent.INVOICE_CREATION,
            daysAwayFromEnding: -14,
            mailTemplate: {
              id: 'mt-4',
            },
          },
          {
            id: 'interval-deactivation-unpaid',
            event: SubscriptionEvent.DEACTIVATION_UNPAID,
            daysAwayFromEnding: 5,
            mailTemplate: {
              id: 'mt-5',
            },
          },
          {
            id: 'interval-deactivation-by-user',
            event: SubscriptionEvent.DEACTIVATION_BY_USER,
            daysAwayFromEnding: null,
            mailTemplate: {
              id: 'mt-6',
            },
          },
          {
            id: 'interval-custom',
            event: SubscriptionEvent.CUSTOM,
            daysAwayFromEnding: -15,
            mailTemplate: {
              id: 'mt-7',
            },
          },
        ],
      },
    ]),
    findFirst: vi.fn(),
  },
  subscriptionInterval: {
    create: vi.fn(),
    deleteMany: vi.fn(),
  },
  periodicJobStep: {
    create: vi.fn().mockResolvedValue({}),
    deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
  },
  periodicJob: {
    findFirst: vi.fn().mockResolvedValue(null),
    findMany: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockImplementation(({ data }) => ({
      id: 'job-1',
      date: data.date,
      executionTime: data.executionTime || new Date(),
      successfullyFinished: data.successfullyFinished || null,
      finishedWithError: data.finishedWithError || null,
      tries: data.tries || 1,
      error: data.error || null,
    })),
    update: vi.fn().mockImplementation(({ data }) => ({
      id: 'job-1',
      ...data,
    })),
    updateMany: vi.fn(),
    updateManyAndReturn: vi
      .fn()
      .mockImplementation(({ where, data }) => [
        { id: 'job-1', date: where.date, tries: 0, ...data },
      ]),
  },
  subscription: {
    findMany: vi.fn().mockResolvedValue([]),
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  invoice: {
    findMany: vi.fn().mockResolvedValue([]),
    create: vi.fn(),
  },
  mailLog: {
    findMany: vi.fn().mockResolvedValue([]),
    findFirst: vi.fn().mockResolvedValue(null),
    create: vi.fn().mockResolvedValue({}),
    count: vi.fn().mockResolvedValue(0),
  },
  memberPlan: {
    create: vi.fn(),
  },
  paymentMethod: {
    create: vi.fn(),
  },
  subscriptionDeactivation: {
    findMany: vi.fn().mockResolvedValue([]),
  },
  $transaction: vi.fn().mockImplementation(async (operations: any) => {
    if (Array.isArray(operations)) {
      return Promise.all(operations);
    }
    return operations;
  }),
});

const createMockSubscriptionController = () => ({
  findAllOpenInvoices: vi.fn().mockResolvedValue([]),
  getActiveSubscriptionsWithoutInvoice: vi.fn().mockResolvedValue([]),
  findUnpaidDueInvoices: vi.fn().mockResolvedValue([]),
  findUnpaidScheduledForDeactivationInvoices: vi.fn().mockResolvedValue([]),
  findActiveExpiredNotAutoRenewSubscriptions: vi.fn().mockResolvedValue([]),
  createInvoice: vi.fn(),
  chargeInvoice: vi.fn(),
  deactivateSubscription: vi.fn(),
  checkInvoiceState: vi.fn(),
});

const createMockMailContext = () => ({
  mailProvider: {
    id: 'fakeMail',
    sendMail: vi.fn().mockResolvedValue(undefined),
    getTemplateUrl: vi.fn(),
    getTemplates: vi.fn(),
    name: 'FakeMail',
    sendRemoteTemplateMail: vi.fn().mockResolvedValue(undefined),
  },
  prisma: null,
  kv: null,
  jwtGenerator: vi.fn().mockResolvedValue('test-jwt-token'),
  isPlaceholderEmail: vi.fn().mockResolvedValue(false),
  buildMailData: vi.fn(
    async ({
      recipient,
      optionalData,
      jwtOverride,
    }: {
      recipient: Record<string, unknown>;
      optionalData: Record<string, unknown>;
      jwtOverride?: string;
    }) => ({
      user: recipient,
      optional: optionalData,
      jwt: jwtOverride ?? 'test-jwt-token',
      currentDate: new Date(),
      purl: '',
      purlCode: '',
      purlQr: '',
    })
  ),
  sendComposedMail: vi.fn().mockResolvedValue({ subject: 'Test subject' }),
});

const createMockPaymentsService = () => ({
  findPaymentProviderByPaymentMethodeId: vi.fn().mockResolvedValue(null),
  getProviders: vi.fn().mockReturnValue([]),
});

const createMockInvoicePaidNotifier = () => ({
  notify: vi.fn().mockResolvedValue(undefined),
});

const createMockPaymentMethodChanges = () => ({
  expirePending: vi.fn().mockResolvedValue(0),
});

type FakeLock = { lost: boolean; release: () => Promise<void> };

type Locks = Pick<DistributedLocks, 'acquire' | 'isLocked'>;

const createDragonflyLocks = () => {
  const held = new Map<string, FakeLock>();
  const locks = {
    acquire: vi.fn(async (name: string): Promise<LockResult> => {
      if (held.has(name)) {
        return { status: 'taken' };
      }

      const lock: FakeLock = {
        lost: false,
        release: async () => {
          if (held.get(name) === lock) {
            held.delete(name);
          }
        },
      };
      held.set(name, lock);

      return { status: 'acquired', lock };
    }),
    isLocked: vi.fn(async (name: string) => held.has(name)),
  } satisfies Locks;

  return { held, ...locks };
};

const createLocksWithoutDragonfly = (
  status: 'not-configured' | 'unavailable' = 'not-configured'
) =>
  ({
    acquire: vi.fn(async (): Promise<LockResult> => ({ status })),
    isLocked: vi.fn(async () => status),
  }) satisfies Locks;

describe('PeriodicJobService', () => {
  let service: PeriodicJobService;
  let mockPrisma: ReturnType<typeof createMockPrisma>;

  /** What each mail of the run was logged as being about. */
  const loggedTriggers = () =>
    mockPrisma.mailLog.create.mock.calls.map(([{ data }]) => ({
      subscription: data.subscription?.connect.id,
      invoice: data.invoice?.connect.id,
    }));

  let mockSubscriptionController: ReturnType<
    typeof createMockSubscriptionController
  >;
  let mockMailContext: ReturnType<typeof createMockMailContext>;
  let mockPaymentsService: ReturnType<typeof createMockPaymentsService>;
  let mockInvoicePaidNotifier: ReturnType<typeof createMockInvoicePaidNotifier>;
  let mockPaymentMethodChanges: ReturnType<
    typeof createMockPaymentMethodChanges
  >;
  let locks: ReturnType<typeof createDragonflyLocks>;

  beforeEach(async () => {
    mockPrisma = createMockPrisma();
    locks = createDragonflyLocks();
    mockSubscriptionController = createMockSubscriptionController();
    mockMailContext = createMockMailContext();
    mockPaymentsService = createMockPaymentsService();
    mockInvoicePaidNotifier = createMockInvoicePaidNotifier();
    mockPaymentMethodChanges = createMockPaymentMethodChanges();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PeriodicJobService,
        InvoiceDeliveryService,
        { provide: PrismaClient, useValue: mockPrisma },
        { provide: SubscriptionService, useValue: mockSubscriptionController },
        { provide: MailContext, useValue: mockMailContext },
        { provide: PaymentsService, useValue: mockPaymentsService },
        {
          provide: InvoicePaidNotifier,
          useValue: mockInvoicePaidNotifier,
        },
        { provide: DistributedLocks, useValue: locks },
        {
          provide: PaymentMethodChangeService,
          useValue: mockPaymentMethodChanges,
        },
      ],
    }).compile();

    service = module.get<PeriodicJobService>(PeriodicJobService);
  });

  describe('subscriptions that ran out without renewal', () => {
    const expired = [
      { id: 'sub-1', paidUntil: new Date('2026-10-20T00:00:00Z') },
      { id: 'sub-2', paidUntil: null, startsAt: new Date('2026-01-01') },
    ];

    beforeEach(() => {
      mockSubscriptionController.findActiveExpiredNotAutoRenewSubscriptions.mockResolvedValue(
        expired
      );
    });

    it('are deactivated one by one', async () => {
      await service.execute(new Date('2026-10-21T03:00:00Z'));

      expect(
        mockPrisma.subscription.update.mock.calls.map(
          ([{ where, data }]: any) => [where.id, data.deactivation.create]
        )
      ).toEqual([
        [
          'sub-1',
          {
            date: new Date('2026-10-20T00:00:00Z'),
            reason: SubscriptionDeactivationReason.userSelfDeactivated,
          },
        ],
        [
          'sub-2',
          {
            date: new Date('2026-01-01'),
            reason: SubscriptionDeactivationReason.userSelfDeactivated,
          },
        ],
      ]);
    });

    // The nightly job stores an expiry with the reason of a cancellation by
    // the subscriber; a receiver is told what it really was.
    it('are reported as cancelled because they expired', async () => {
      const deactivated = new Set<string>();
      const dispatch = vi.fn().mockResolvedValue(undefined);

      mockPrisma.subscription.update.mockImplementation(
        async ({ where }: any) => deactivated.add(where.id)
      );
      Object.assign(service, {
        [WEBHOOK_SENDER_PROPERTY]: {
          dispatch,
          prisma: {
            subscription: {
              findUnique: vi.fn(async ({ where }: any) => ({
                id: where.id,
                userID: 'user-1',
                memberPlanID: 'plan-1',
                deactivation:
                  deactivated.has(where.id) ?
                    {
                      id: `deactivation-of-${where.id}`,
                      date: new Date('2026-10-20T00:00:00Z'),
                      reason: 'userSelfDeactivated',
                    }
                  : null,
                replacedBy: [],
              })),
            },
          },
        },
      });

      await service.execute(new Date('2026-10-21T03:00:00Z'));
      await new Promise(resolve => setImmediate(resolve));

      expect(
        dispatch.mock.calls.map(([type, data, options]) => [
          type,
          data.subscriptionId,
          data.reason,
          options,
        ])
      ).toEqual([
        [
          'subscription.cancelled',
          'sub-1',
          'expired',
          { dedupeKey: 'subscription.cancelled:deactivation-of-sub-1:expired' },
        ],
        [
          'subscription.cancelled',
          'sub-2',
          'expired',
          { dedupeKey: 'subscription.cancelled:deactivation-of-sub-2:expired' },
        ],
      ]);
    });
  });

  it('is defined', () => {
    expect(service).toBeDefined();
  });

  it('expires unfinished payment method changes before charging invoices', async () => {
    const calls: string[] = [];
    mockPaymentMethodChanges.expirePending.mockImplementation(async () => {
      calls.push('expire');
      return 0;
    });
    mockSubscriptionController.findUnpaidDueInvoices.mockImplementation(
      async () => {
        calls.push('charge');
        return [];
      }
    );

    await service.execute(new Date('2026-10-21T03:00:00Z'));

    expect(mockPaymentMethodChanges.expirePending).toHaveBeenCalledWith(
      expect.any(Date)
    );
    expect(calls).toEqual(['expire', 'charge']);
  });

  it('create invoice', async () => {
    const mail = 'dev-mail@test.wepublish.com';
    const renewalDate = add(new Date(), { days: 13 });

    const mockSubscription = {
      id: 'sub-1',
      userID: 'user-1',
      memberPlanID: 'plan-yearly',
      paymentMethodID: 'stripe',
      paymentPeriodicity: PaymentPeriodicity.yearly,
      paidUntil: renewalDate,
      autoRenew: true,
      monthlyAmount: 200,
      startsAt: sub(renewalDate, { months: 12 }),
      currency: Currency.CHF,
      user: {
        id: 'user-1',
        name: 'test user',
        email: mail,
      },
      memberPlan: {
        name: 'yearly',
        slug: 'yearly',
      },
      periods: [
        {
          startsAt: sub(renewalDate, { months: 12 }),
          endsAt: renewalDate,
          paymentPeriodicity: PaymentPeriodicity.yearly,
          amount: 2300,
        },
      ],
    };

    const createdInvoice = {
      id: 'inv-new',
      dueAt: renewalDate,
      mail,
      description: 'yearly renewal of subscription yearly',
      scheduledDeactivationAt: add(renewalDate, { days: 5 }),
      paidAt: null,
      canceledAt: null,
      manuallySetAsPaidByUserId: null,
      items: [
        {
          name: 'yearly',
          description: 'yearly renewal of subscription yearly',
          quantity: 1,
          amount: 2400,
        },
      ],
    };

    mockSubscriptionController.getActiveSubscriptionsWithoutInvoice.mockResolvedValue(
      [mockSubscription]
    );
    mockSubscriptionController.createInvoice.mockResolvedValue(createdInvoice);

    await service.execute();

    expect(loggedTriggers()).toEqual([
      { subscription: 'sub-1', invoice: 'inv-new' },
    ]);

    // Verify invoice was created
    expect(mockSubscriptionController.createInvoice).toHaveBeenCalledTimes(1);
    expect(mockSubscriptionController.createInvoice).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'sub-1' }),
      expect.any(Date)
    );

    // Verify no deactivations
    expect(
      mockSubscriptionController.deactivateSubscription
    ).not.toHaveBeenCalled();
  });

  describe('a flow that creates invoices 38 days ahead', () => {
    const runDate = startOfDay(new Date());

    const subscriptionEnding = (
      daysAhead: number,
      paymentPeriodicity: PaymentPeriodicity
    ): any => ({
      id: 'sub-1',
      userID: 'user-1',
      memberPlanID: 'plan-1',
      paymentMethodID: 'stripe',
      paymentPeriodicity,
      paidUntil: add(runDate, { days: daysAhead }),
      autoRenew: true,
      monthlyAmount: 200,
      currency: Currency.CHF,
      user: { id: 'user-1', name: 'test user', email: 'reader@example.com' },
      memberPlan: { name: 'plan', slug: 'plan' },
      periods: [],
    });

    const createInvoiceFor = (subscription: any) =>
      service['createInvoice']({ isRetry: false, date: runDate }, subscription);

    beforeEach(() => {
      mockPrisma.subscriptionFlow.findMany.mockResolvedValue([
        {
          id: 'default-flow',
          default: true,
          memberPlanId: null,
          autoRenewal: [],
          periodicities: [],
          paymentMethods: [],
          intervals: [
            {
              id: 'interval-invoice-creation',
              event: SubscriptionEvent.INVOICE_CREATION,
              daysAwayFromEnding: -38,
              mailTemplate: null,
            },
            {
              id: 'interval-deactivation-unpaid',
              event: SubscriptionEvent.DEACTIVATION_UNPAID,
              daysAwayFromEnding: 5,
              mailTemplate: null,
            },
          ],
        },
      ]);
      mockSubscriptionController.createInvoice.mockResolvedValue({
        id: 'inv-new',
        items: [],
      });
    });

    it('invoices a yearly subscription 38 days before it ends', async () => {
      await createInvoiceFor(subscriptionEnding(38, PaymentPeriodicity.yearly));

      expect(mockSubscriptionController.createInvoice).toHaveBeenCalledTimes(1);
    });

    it('leaves a yearly subscription alone that ends later than that', async () => {
      await createInvoiceFor(subscriptionEnding(39, PaymentPeriodicity.yearly));

      expect(mockSubscriptionController.createInvoice).not.toHaveBeenCalled();
    });

    // 38 days is longer than a month: the invoice of the month after would
    // be created the day the month before begins.
    it('waits with a monthly subscription until 25 days before it ends', async () => {
      await createInvoiceFor(
        subscriptionEnding(26, PaymentPeriodicity.monthly)
      );

      expect(mockSubscriptionController.createInvoice).not.toHaveBeenCalled();

      await createInvoiceFor(
        subscriptionEnding(25, PaymentPeriodicity.monthly)
      );

      expect(mockSubscriptionController.createInvoice).toHaveBeenCalledTimes(1);
    });
  });

  it('charge invoice offsession', async () => {
    const mail = 'dev-mail@test.wepublish.com';
    const renewalDate = new Date();

    const mockInvoice = {
      id: 'inv-1',
      dueAt: renewalDate,
      mail,
      paidAt: null,
      canceledAt: null,
      manuallySetAsPaidByUserId: null,
      scheduledDeactivationAt: add(renewalDate, { days: 5 }),
      currency: Currency.CHF,
      items: [{ amount: 2400, quantity: 1, name: 'Yearly Sub' }],
      subscriptionPeriods: [],
      subscription: {
        id: 'sub-1',
        memberPlanID: 'plan-yearly',
        paymentMethodID: 'stripe',
        paymentPeriodicity: PaymentPeriodicity.yearly,
        paidUntil: renewalDate,
        autoRenew: true,
        monthlyAmount: 200,
        currency: Currency.CHF,
        paymentMethod: {
          id: 'stripe',
          paymentProviderID: 'stripe',
        },
        memberPlan: { name: 'yearly' },
        user: {
          id: 'user-1',
          email: mail,
          paymentProviderCustomers: [
            { paymentProviderID: 'stripe', customerID: 'testId' },
          ],
        },
      },
    };

    mockSubscriptionController.findUnpaidDueInvoices.mockResolvedValue([
      mockInvoice,
    ]);
    mockSubscriptionController.chargeInvoice.mockResolvedValue({
      action: {
        type: SubscriptionEvent.RENEWAL_SUCCESS,
        daysAwayFromEnding: null,
        mailTemplateId: 'default-RENEWAL_SUCCESS',
      },
    });

    await service.execute();

    // Verify invoice was charged
    expect(mockSubscriptionController.chargeInvoice).toHaveBeenCalledTimes(1);

    // Verify no deactivation
    expect(
      mockSubscriptionController.deactivateSubscription
    ).not.toHaveBeenCalled();

    expect(mockInvoicePaidNotifier.notify).toHaveBeenCalledWith('inv-1');
    expect(mockMailContext.sendComposedMail).not.toHaveBeenCalled();
  });

  it('charge invoice onsession', async () => {
    const mail = 'dev-mail@test.wepublish.com';
    const renewalDate = new Date();

    const mockInvoice = {
      id: 'inv-1',
      dueAt: renewalDate,
      mail,
      paidAt: null,
      canceledAt: null,
      manuallySetAsPaidByUserId: null,
      scheduledDeactivationAt: add(renewalDate, { days: 5 }),
      currency: Currency.CHF,
      items: [{ amount: 2400, quantity: 1, name: 'Yearly Sub' }],
      subscriptionPeriods: [],
      subscription: {
        id: 'sub-1',
        memberPlanID: 'plan-yearly',
        paymentMethodID: 'payrexx',
        paymentPeriodicity: PaymentPeriodicity.yearly,
        paidUntil: renewalDate,
        autoRenew: true,
        monthlyAmount: 200,
        currency: Currency.CHF,
        paymentMethod: {
          id: 'payrexx',
          paymentProviderID: 'payrexx',
        },
        memberPlan: { name: 'yearly' },
        user: {
          id: 'user-1',
          email: mail,
          paymentProviderCustomers: [],
        },
      },
    };

    mockSubscriptionController.findUnpaidDueInvoices.mockResolvedValue([
      mockInvoice,
    ]);
    mockSubscriptionController.chargeInvoice.mockResolvedValue({
      action: null,
    });

    await service.execute();

    // Verify invoice charge was attempted
    expect(mockSubscriptionController.chargeInvoice).toHaveBeenCalledTimes(1);

    // Verify no deactivation
    expect(
      mockSubscriptionController.deactivateSubscription
    ).not.toHaveBeenCalled();
  });

  it('logs the invoice a failed-charge mail is about', async () => {
    const mail = 'dev-mail@test.wepublish.com';
    const renewalDate = new Date();

    const mockInvoice = {
      id: 'inv-1',
      dueAt: renewalDate,
      mail,
      paidAt: null,
      canceledAt: null,
      manuallySetAsPaidByUserId: null,
      scheduledDeactivationAt: add(renewalDate, { days: 5 }),
      currency: Currency.CHF,
      items: [{ amount: 2400, quantity: 1, name: 'Yearly Sub' }],
      subscriptionPeriods: [],
      subscription: {
        id: 'sub-1',
        memberPlanID: 'plan-yearly',
        paymentMethodID: 'payrexx',
        paymentPeriodicity: PaymentPeriodicity.yearly,
        paidUntil: renewalDate,
        autoRenew: true,
        monthlyAmount: 200,
        currency: Currency.CHF,
        paymentMethod: {
          id: 'payrexx',
          paymentProviderID: 'payrexx',
        },
        memberPlan: { name: 'yearly' },
        user: {
          id: 'user-1',
          email: mail,
          paymentProviderCustomers: [],
        },
      },
    };

    mockSubscriptionController.findUnpaidDueInvoices.mockResolvedValue([
      mockInvoice,
    ]);
    mockSubscriptionController.chargeInvoice.mockResolvedValue({
      action: {
        type: SubscriptionEvent.RENEWAL_FAILED,
        daysAwayFromEnding: null,
        mailTemplateId: 'template-failed',
      },
      errorCode: 'card_declined',
    });

    await service.execute();

    expect(loggedTriggers()).toEqual([
      { subscription: 'sub-1', invoice: 'inv-1' },
    ]);
  });

  it('charges again but keeps the failed-charge mail back until its days are up', async () => {
    const mail = 'dev-mail@test.wepublish.com';
    const renewalDate = new Date();

    const mockInvoice = {
      id: 'inv-1',
      dueAt: renewalDate,
      mail,
      paidAt: null,
      canceledAt: null,
      manuallySetAsPaidByUserId: null,
      scheduledDeactivationAt: add(renewalDate, { days: 5 }),
      currency: Currency.CHF,
      items: [{ amount: 2400, quantity: 1, name: 'Yearly Sub' }],
      subscriptionPeriods: [],
      subscription: {
        id: 'sub-1',
        memberPlanID: 'plan-yearly',
        paymentMethodID: 'payrexx',
        paymentPeriodicity: PaymentPeriodicity.yearly,
        paidUntil: renewalDate,
        autoRenew: true,
        monthlyAmount: 200,
        currency: Currency.CHF,
        paymentMethod: {
          id: 'payrexx',
          paymentProviderID: 'payrexx',
        },
        memberPlan: { name: 'yearly' },
        user: {
          id: 'user-1',
          email: mail,
          paymentProviderCustomers: [],
        },
      },
    };

    mockSubscriptionController.findUnpaidDueInvoices.mockResolvedValue([
      mockInvoice,
    ]);
    mockSubscriptionController.chargeInvoice.mockResolvedValue({
      action: {
        type: SubscriptionEvent.RENEWAL_FAILED,
        daysAwayFromEnding: null,
        mailTemplateId: 'template-failed',
        sendAsLetter: false,
        mailRepeatDays: 7,
        letterRepeatDays: null,
      },
      errorCode: 'card_declined',
    });

    mockPrisma.mailLog.findFirst.mockResolvedValueOnce({
      sentDate: sub(new Date(), { days: 2 }),
    });

    await service.execute();

    expect(mockSubscriptionController.chargeInvoice).toHaveBeenCalledTimes(1);
    expect(mockPrisma.mailLog.create).not.toHaveBeenCalled();
  });

  it('disable subscription', async () => {
    const mail = 'dev-mail@test.wepublish.com';
    const renewalDate = sub(new Date(), { days: 1 });

    const mockUnpaidInvoice = {
      id: 'inv-1',
      dueAt: renewalDate,
      mail,
      scheduledDeactivationAt: renewalDate,
      currency: Currency.CHF,
      paidAt: null,
      canceledAt: null,
      items: [{ amount: 2400, quantity: 1, name: 'Yearly Sub' }],
      subscription: {
        id: 'sub-1',
        memberPlanID: 'plan-yearly',
        paymentMethodID: 'payrexx',
        paymentPeriodicity: PaymentPeriodicity.yearly,
        autoRenew: true,
        monthlyAmount: 200,
        currency: Currency.CHF,
        user: {
          id: 'user-1',
          email: mail,
        },
      },
    };

    mockSubscriptionController.findUnpaidScheduledForDeactivationInvoices.mockResolvedValue(
      [mockUnpaidInvoice]
    );

    await service.execute();

    expect(loggedTriggers()).toEqual([
      { subscription: 'sub-1', invoice: 'inv-1' },
    ]);

    // Verify subscription was deactivated
    expect(
      mockSubscriptionController.deactivateSubscription
    ).toHaveBeenCalledTimes(1);
    expect(
      mockSubscriptionController.deactivateSubscription
    ).toHaveBeenCalledWith(expect.objectContaining({ id: 'inv-1' }));
  });

  it('send custom email', async () => {
    const mail = 'dev-mail@test.wepublish.com';
    const renewalDate = add(new Date(), { days: 15 });

    // The sendCustomSubscriptionEmails method queries subscriptions whose
    // paidUntil matches the custom event days. With daysAwayFromEnding=-15,
    // it looks for subscriptions with paidUntil around renewalDate.
    const mockSubscriptionWithEvent = {
      id: 'sub-1',
      memberPlanID: 'plan-yearly',
      paymentMethodID: 'payrexx-subscription',
      paymentPeriodicity: PaymentPeriodicity.yearly,
      paidUntil: renewalDate,
      autoRenew: true,
      monthlyAmount: 200,
      currency: Currency.CHF,
      deactivation: null,
      user: {
        id: 'user-1',
        name: 'test user',
        email: mail,
      },
      memberPlan: { name: 'yearly' },
    };

    // Mock subscription.findMany to return matching subscription for custom mail
    mockPrisma.subscription.findMany.mockResolvedValue([
      mockSubscriptionWithEvent,
    ]);
    mockPrisma.invoice.findMany.mockResolvedValue([]);

    await service.execute();

    expect(loggedTriggers()).toEqual([
      { subscription: 'sub-1', invoice: undefined },
    ]);

    // The custom mail sending is triggered through MailController internally.
    // The test verifies the subscription query was made for custom events.
    expect(mockPrisma.subscription.findMany).toHaveBeenCalled();
  });

  describe('a mail the provider refuses', () => {
    const customMailSubscription = () => ({
      id: 'sub-1',
      memberPlanID: 'plan-yearly',
      paymentMethodID: 'payrexx-subscription',
      paymentPeriodicity: PaymentPeriodicity.yearly,
      paidUntil: add(new Date(), { days: 15 }),
      autoRenew: true,
      monthlyAmount: 200,
      currency: Currency.CHF,
      deactivation: null,
      user: {
        id: 'user-1',
        name: 'test user',
        email: 'bea.bregante@bluewin.ch',
      },
      memberPlan: { name: 'yearly' },
    });

    const successfulRuns = () =>
      mockPrisma.periodicJob.update.mock.calls.filter(
        ([{ data }]: any) => data.successfullyFinished
      );

    it('lets the run finish when only that one recipient is at fault', async () => {
      mockPrisma.subscription.findMany.mockResolvedValue([
        customMailSubscription(),
      ]);
      mockMailContext.sendComposedMail.mockRejectedValue(
        new MailProviderRecipientError(
          'Mandrill rejected bea.bregante@bluewin.ch: spam'
        )
      );

      await expect(service.execute()).resolves.toBeUndefined();

      expect(successfulRuns()).toHaveLength(1);
    });

    it('records the refusal on the mail log so it is not lost', async () => {
      mockPrisma.subscription.findMany.mockResolvedValue([
        customMailSubscription(),
      ]);
      mockMailContext.sendComposedMail.mockRejectedValue(
        new MailProviderRecipientError(
          'Mandrill rejected bea.bregante@bluewin.ch: spam'
        )
      );

      await service.execute();

      expect(mockPrisma.mailLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            state: 'rejected',
            error: 'Mandrill rejected bea.bregante@bluewin.ch: spam',
          }),
        })
      );
    });

    // A broken Word attachment, or a pdf renderer that is down, concerns the
    // mails of one template; the renewals of everyone else still go out.
    it('lets the run finish when the attachments of a mail cannot be rendered', async () => {
      mockPrisma.subscription.findMany.mockResolvedValue([
        customMailSubscription(),
      ]);
      mockMailContext.sendComposedMail.mockRejectedValue(
        new MailAttachmentError(
          'Attachment "Vertrag" could not be rendered: Gotenberg is down'
        )
      );

      await expect(service.execute()).resolves.toBeUndefined();

      expect(successfulRuns()).toHaveLength(1);
      expect(mockPrisma.mailLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            state: 'rejected',
            error:
              'Attachment "Vertrag" could not be rendered: Gotenberg is down',
          }),
        })
      );
    });

    it('still fails the run when the provider itself refuses to send', async () => {
      mockPrisma.subscription.findMany.mockResolvedValue([
        customMailSubscription(),
      ]);
      mockMailContext.sendComposedMail.mockRejectedValue(
        new MailProviderError('Mandrill rejected sender@example.com: unsigned')
      );

      await expect(service.execute()).rejects.toThrow('unsigned');

      expect(successfulRuns()).toHaveLength(0);
    });
  });

  it('Periodic after error rerun', async () => {
    const today = new Date();

    // Simulate a previous failed job
    mockPrisma.periodicJob.findFirst.mockResolvedValue({
      id: 'job-failed',
      date: sub(today, { days: 1 }),
      executionTime: sub(today, { days: 1 }),
      finishedWithError: sub(today, { days: 1 }),
      successfullyFinished: null,
      tries: 1,
      error: 'error Message',
    });

    // The retry updates the failed job, then creates a new one for today
    mockPrisma.periodicJob.update.mockResolvedValue({
      id: 'job-failed',
      date: sub(today, { days: 1 }),
      executionTime: new Date(),
      tries: 2,
    });

    await service.execute();

    // Should retry the failed job and run today's job
    expect(mockPrisma.periodicJob.update).toHaveBeenCalled();
    expect(mockPrisma.periodicJob.create).toHaveBeenCalled();
  });

  it('Test failing periodic job with recovery', async () => {
    const today = new Date();

    // First, set up a successful previous job
    mockPrisma.periodicJob.findFirst.mockResolvedValue({
      id: 'job-prev',
      date: sub(today, { days: 1 }),
      executionTime: sub(today, { days: 1 }),
      successfullyFinished: sub(today, { days: 1 }),
      finishedWithError: null,
      tries: 1,
      error: null,
    });

    // Set up a subscription that will need an invoice
    const renewalDate = add(new Date(), { days: 13 });
    const mockSubscription = {
      id: 'sub-1',
      memberPlanID: 'plan-yearly',
      paymentMethodID: 'stripe',
      paymentPeriodicity: PaymentPeriodicity.yearly,
      paidUntil: renewalDate,
      autoRenew: true,
      monthlyAmount: 200,
      startsAt: sub(renewalDate, { months: 12 }),
      user: { id: 'user-1', email: 'dev-mail@test.wepublish.com' },
      memberPlan: { name: 'yearly' },
      periods: [],
    };

    // Simulate missing INVOICE_CREATION interval by returning flows without it
    mockPrisma.subscriptionFlow.findMany.mockResolvedValue([
      {
        id: 'default-flow',
        default: true,
        memberPlanId: null,
        autoRenewal: [],
        legacy: [true, false],
        periodicities: [],
        paymentMethods: [],
        intervals: [],
      },
    ]);

    mockSubscriptionController.getActiveSubscriptionsWithoutInvoice.mockResolvedValue(
      [mockSubscription]
    );

    // Execute should fail because no invoice creation interval exists
    try {
      await service.execute();
      throw new Error('Expected to throw');
    } catch (e) {
      expect((e as Error).toString()).toContain(
        'NotFoundException: No invoice creation date found!'
      );
    }

    // Restore the flow intervals and try again
    mockPrisma.subscriptionFlow.findMany.mockResolvedValue([
      {
        id: 'default-flow',
        default: true,
        memberPlanId: null,
        autoRenewal: [],
        legacy: [true, false],
        periodicities: [],
        paymentMethods: [],
        intervals: [
          {
            id: 'interval-invoice-creation',
            event: SubscriptionEvent.INVOICE_CREATION,
            daysAwayFromEnding: -14,
            mailTemplate: {
              id: 'mt-4',
            },
          },
          {
            id: 'interval-deactivation-unpaid',
            event: SubscriptionEvent.DEACTIVATION_UNPAID,
            daysAwayFromEnding: 5,
            mailTemplate: {
              id: 'mt-5',
            },
          },
        ],
      },
    ]);

    // Simulate the failed job that needs retry
    mockPrisma.periodicJob.findFirst.mockResolvedValue({
      id: 'job-failed',
      date: startOfDay(today),
      executionTime: today,
      finishedWithError: today,
      successfullyFinished: null,
      tries: 3,
      error: 'No invoice creation date found!',
    });

    mockSubscriptionController.createInvoice.mockResolvedValue({
      id: 'inv-new',
    });

    await service.execute();

    // Should have retried and succeeded
    expect(mockPrisma.periodicJob.update).toHaveBeenCalled();
  });

  it('Test Mail sending with empty user passes email as undefined', async () => {
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-expect-error
    const user: User = {};
    const action: Action = {
      type: SubscriptionEvent.INVOICE_CREATION,
      daysAwayFromEnding: 10,
      mailTemplateId: 'template',
    };
    await service['sendTemplateMail'](action, user, true, {}, new Date());
    expect(mockMailContext.sendComposedMail).toHaveBeenCalledWith(
      expect.objectContaining({
        recipient: undefined,
        mailTemplateId: 'template',
      })
    );
  });

  it('lets the mails of the nightly run try again after a provider hiccup', async () => {
    const action: Action = {
      type: SubscriptionEvent.INVOICE_CREATION,
      daysAwayFromEnding: 10,
      mailTemplateId: 'template',
      sendAsLetter: false,
    };
    await service['sendTemplateMail'](
      action,
      { id: 'user-1', email: 'jane@example.com' } as User,
      false,
      {},
      new Date()
    );
    expect(mockMailContext.sendComposedMail).toHaveBeenCalledWith(
      expect.objectContaining({ retryTransient: true })
    );
  });

  it('Test Mail no template', async () => {
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-expect-error
    const user: User = {};
    const action: Action = {
      type: SubscriptionEvent.INVOICE_CREATION,
      daysAwayFromEnding: 10,
      mailTemplateId: null,
    };

    await service['sendTemplateMail'](action, user, true, {}, new Date());
  });

  it('Test Mail no user', async () => {
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-expect-error
    const user: User = null;
    const action: Action = {
      type: SubscriptionEvent.INVOICE_CREATION,
      daysAwayFromEnding: 10,
      mailTemplateId: 'template',
    };
    await service['sendTemplateMail'](action, user, true, {}, new Date());
  });

  describe('letter mode', () => {
    const user = { id: 'user-1', email: 'jane@example.com' } as User;
    const action = (sendAsLetter: boolean): Action => ({
      type: SubscriptionEvent.INVOICE_CREATION,
      daysAwayFromEnding: 10,
      mailTemplateId: 'template',
      sendAsLetter,
    });
    let letterSender: {
      isConfigured: Mock;
      canReceiveLetters: Mock;
      sendLetter: Mock;
    };

    beforeEach(() => {
      letterSender = {
        isConfigured: vi.fn(async () => true),
        canReceiveLetters: vi.fn(() => true),
        sendLetter: vi.fn(async () => 'log-1'),
      };
      (mockMailContext as any).letterSender = letterSender;
      (mockPrisma as any).userDeliveryPreference = {
        findUnique: vi.fn(async () => ({ channel: 'letter' })),
      };
      (mockPrisma as any).mailTemplateVariant = {
        findUnique: vi.fn(async () => ({ id: 'variant-1' })),
      };
      (mockPrisma as any).user = {
        findUnique: vi.fn(async () => ({ ...user, address: { city: 'Bern' } })),
      };
    });

    it('prints an event switched to letters for a user in letter mode', async () => {
      await service['sendTemplateMail'](
        action(true),
        user,
        false,
        {},
        new Date()
      );

      expect(letterSender.sendLetter).toHaveBeenCalledTimes(1);
      expect(mockMailContext.sendComposedMail).not.toHaveBeenCalled();
    });

    it('mails an event that is not switched to letters', async () => {
      await service['sendTemplateMail'](
        action(false),
        user,
        false,
        {},
        new Date()
      );

      expect(letterSender.sendLetter).not.toHaveBeenCalled();
      expect(mockMailContext.sendComposedMail).toHaveBeenCalledTimes(1);
    });

    // A print vendor outage must not abort invoicing for everyone else.
    it('steps over a letter the vendor refused', async () => {
      letterSender.sendLetter.mockRejectedValue(new Error('vendor down'));

      await expect(
        service['sendTemplateMail'](action(true), user, false, {}, new Date())
      ).resolves.toBeUndefined();
    });
  });

  describe('the invoice at the payment provider', () => {
    const runDate = startOfDay(new Date('2026-11-02T03:00:00'));
    const user = { id: 'user-1', email: 'jane@example.com' } as User;
    const subscription: any = {
      id: 'sub-1',
      memberPlanID: 'mp-1',
      paymentMethodID: 'pm-1',
      autoRenew: true,
      paymentPeriodicity: PaymentPeriodicity.yearly,
      // the default flow invoices 14 days ahead
      paidUntil: add(runDate, { days: 14 }),
      periods: [],
      user,
      memberPlan: { name: 'Plan' },
    };
    const createdInvoice = { id: 'inv-1', items: [] };
    const intent = {
      intentID: '42',
      intentSecret: '',
      intentData: '{"id":42}',
      state: PaymentState.submitted,
    };
    const document = {
      content: Buffer.from('pdf'),
      name: 'RE-1.pdf',
      mime: 'application/pdf',
    };
    let provider: {
      createRemoteInvoice: Mock;
      renderRemoteInvoice: Mock;
      markRemoteInvoiceSent: Mock;
      deliversInvoiceItself: Mock;
    };
    let letterSender: {
      isConfigured: Mock;
      canReceiveLetters: Mock;
      sendLetter: Mock;
    };

    const flowWithLetterInvoices = () =>
      mockPrisma.subscriptionFlow.findMany.mockResolvedValue([
        {
          id: 'default-flow',
          default: true,
          memberPlanId: null,
          autoRenewal: [],
          legacy: [true, false],
          periodicities: [],
          paymentMethods: [],
          intervals: [
            {
              id: 'interval-invoice-creation',
              event: SubscriptionEvent.INVOICE_CREATION,
              daysAwayFromEnding: -14,
              mailTemplate: { id: 'mt-4' },
              sendAsLetter: true,
            },
            {
              id: 'interval-deactivation-unpaid',
              event: SubscriptionEvent.DEACTIVATION_UNPAID,
              daysAwayFromEnding: 5,
              mailTemplate: { id: 'mt-5' },
            },
          ],
        },
      ]);

    const createInvoice = () =>
      service['createInvoice']({ date: runDate, isRetry: false }, subscription);

    beforeEach(() => {
      provider = {
        createRemoteInvoice: vi.fn(async () => ({ intent })),
        renderRemoteInvoice: vi.fn(async () => undefined),
        markRemoteInvoiceSent: vi.fn(async () => undefined),
        deliversInvoiceItself: vi.fn(async () => true),
      };
      mockPaymentsService.findPaymentProviderByPaymentMethodeId.mockResolvedValue(
        provider
      );
      (mockPaymentsService as any).findByInvoiceId = vi.fn(async () => []);
      mockSubscriptionController.createInvoice.mockResolvedValue(
        createdInvoice
      );
      (mockPrisma as any).payment = {
        create: vi.fn(async ({ data }) => ({ id: 'pay-1', ...data })),
        update: vi.fn(),
        delete: vi.fn(),
        deleteMany: vi.fn(),
      };
      (mockPrisma as any).subscriptionPeriod = { deleteMany: vi.fn() };
      (mockPrisma as any).invoiceItem = { deleteMany: vi.fn() };
      (mockPrisma as any).invoice.delete = vi.fn();
      letterSender = {
        isConfigured: vi.fn(async () => true),
        canReceiveLetters: vi.fn(() => true),
        sendLetter: vi.fn(async () => 'log-1'),
        sendsAutomatically: vi.fn(async () => false),
        withdrawHeldLetter: vi.fn(async () => 'left'),
      };
      (mockMailContext as any).letterSender = letterSender;
      (mockPrisma as any).userDeliveryPreference = {
        findUnique: vi.fn(async () => ({ channel: MailChannel.letter })),
        findMany: vi.fn(async () => [{ userId: 'user-1' }]),
      };
      (mockPrisma as any).mailTemplateVariant = {
        findUnique: vi.fn(async () => ({ id: 'variant-1' })),
      };
      (mockPrisma as any).user = {
        findUnique: vi.fn(async () => ({
          ...user,
          address: { city: 'Bern', country: 'CH' },
        })),
      };
      flowWithLetterInvoices();
    });

    it('has the provider render the invoice for a reader in letter mode and prints it after the letter', async () => {
      provider.createRemoteInvoice.mockResolvedValue({ intent, document });

      await expect(createInvoice()).resolves.toBe('created');

      expect(letterSender.canReceiveLetters).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'user-1' }),
        { withPaymentSlip: true }
      );
      expect(provider.createRemoteInvoice).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: MailChannel.letter,
          invoice: expect.objectContaining({ id: 'inv-1' }),
        })
      );
      expect(letterSender.sendLetter).toHaveBeenCalledWith(
        expect.objectContaining({
          recipient: expect.objectContaining({ id: 'user-1' }),
          attachment: { content: Buffer.from('pdf'), name: 'RE-1.pdf' },
        })
      );
      expect(mockMailContext.sendComposedMail).not.toHaveBeenCalled();
    });

    it('has the provider email the invoice for a reader on mail', async () => {
      mockPrisma.userDeliveryPreference.findUnique.mockResolvedValue(null);

      await createInvoice();

      expect(provider.createRemoteInvoice).toHaveBeenCalledWith(
        expect.objectContaining({ channel: MailChannel.mail })
      );
      expect(letterSender.sendLetter).not.toHaveBeenCalled();
      expect(mockMailContext.sendComposedMail).toHaveBeenCalledTimes(1);
    });

    it('keeps the provider invoice as a payment, so the nightly poll sees it being paid', async () => {
      await createInvoice();

      expect(mockPrisma.payment.create).toHaveBeenCalledWith({
        data: {
          invoiceID: 'inv-1',
          paymentMethodID: 'pm-1',
          state: PaymentState.created,
        },
      });
      // created before the provider is asked, so an id that could not be
      // stored afterwards still leaves a trace
      expect(
        mockPrisma.payment.create.mock.invocationCallOrder[0]
      ).toBeLessThan(provider.createRemoteInvoice.mock.invocationCallOrder[0]);
      expect(mockPrisma.payment.update).toHaveBeenCalledWith({
        where: { id: 'pay-1' },
        data: expect.objectContaining({
          state: PaymentState.submitted,
          intentID: '42',
          intentData: '{"id":42}',
        }),
      });
    });

    // Cancelling would leave the invoice's future period behind, which keeps
    // the next run from invoicing the subscription again.
    it('removes the invoice when the provider could not create it, so the next run tries again', async () => {
      provider.createRemoteInvoice.mockRejectedValue(new Error('bexio down'));

      await expect(createInvoice()).resolves.toEqual({
        failed: expect.stringContaining('bexio down'),
      });

      expect(mockPrisma.payment.deleteMany).toHaveBeenCalledWith({
        where: { invoiceID: 'inv-1' },
      });
      expect(mockPrisma.subscriptionPeriod.deleteMany).toHaveBeenCalledWith({
        where: { invoiceID: 'inv-1' },
      });
      expect(mockPrisma.invoiceItem.deleteMany).toHaveBeenCalledWith({
        where: { invoiceId: 'inv-1' },
      });
      expect(mockPrisma.invoice.delete).toHaveBeenCalledWith({
        where: { id: 'inv-1' },
      });
      expect(letterSender.sendLetter).not.toHaveBeenCalled();
      expect(mockMailContext.sendComposedMail).not.toHaveBeenCalled();
    });

    it('still sends the mail when the provider created the invoice but could not deliver it', async () => {
      mockPrisma.userDeliveryPreference.findUnique.mockResolvedValue(null);
      provider.createRemoteInvoice.mockResolvedValue({
        intent,
        deliveryError: 'smtp down',
      });

      await expect(createInvoice()).resolves.toBe('created');

      expect(mockPrisma.payment.update).toHaveBeenCalled();
      expect(mockPrisma.invoice.delete).not.toHaveBeenCalled();
      expect(mockMailContext.sendComposedMail).toHaveBeenCalledTimes(1);
    });

    // A cover letter without the invoice is of no use; the night sweep posts
    // the letter once the pdf can be fetched.
    it('holds the letter back when the provider could not render the invoice', async () => {
      provider.createRemoteInvoice.mockResolvedValue({
        intent,
        deliveryError: 'pdf failed',
      });

      await expect(createInvoice()).resolves.toBe('created');

      expect(mockPrisma.payment.update).toHaveBeenCalled();
      expect(mockPrisma.invoice.delete).not.toHaveBeenCalled();
      expect(letterSender.sendLetter).not.toHaveBeenCalled();
      expect(mockMailContext.sendComposedMail).not.toHaveBeenCalled();
    });

    it('leaves no payment behind for a provider without invoices of its own', async () => {
      provider.createRemoteInvoice.mockResolvedValue(undefined);

      await createInvoice();

      expect(mockPrisma.payment.delete).toHaveBeenCalledWith({
        where: { id: 'pay-1' },
      });
      expect(letterSender.sendLetter).toHaveBeenCalledTimes(1);
    });

    it('sends without a payment when no provider handles the payment method', async () => {
      mockPaymentsService.findPaymentProviderByPaymentMethodeId.mockResolvedValue(
        null
      );

      await createInvoice();

      expect(mockPrisma.payment.create).not.toHaveBeenCalled();
      expect(letterSender.sendLetter).toHaveBeenCalledTimes(1);
    });

    describe('posting the invoice letters still missing', () => {
      const openInvoice: any = {
        id: 'inv-1',
        createdAt: new Date('2026-11-01T03:00:00'),
        subscription: {
          ...subscription,
          paymentMethod: { id: 'pm-1' },
        },
      };

      beforeEach(() => {
        mockSubscriptionController.findAllOpenInvoices.mockResolvedValue([
          openInvoice,
        ]);
        mockPrisma.mailLog.findMany.mockResolvedValue([
          { state: MailLogState.rejected },
        ]);
        (mockPaymentsService as any).findByInvoiceId.mockResolvedValue([
          { id: 'pay-1', intentID: '42', paymentMethodID: 'pm-1' },
        ]);
        provider.renderRemoteInvoice.mockResolvedValue(document);
      });

      it('prints the invoice again when the vendor refused the letter', async () => {
        await service.postMissingInvoiceDeliveries(runDate);

        expect(mockPrisma.mailLog.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              recipientID: 'user-1',
              mailTemplateId: 'mt-4',
              channel: MailChannel.letter,
              sentDate: { gte: openInvoice.createdAt },
            }),
          })
        );
        expect(provider.renderRemoteInvoice).toHaveBeenCalledWith({
          payment: expect.objectContaining({ intentID: '42' }),
        });
        expect(letterSender.sendLetter).toHaveBeenCalledWith(
          expect.objectContaining({
            attachment: { content: Buffer.from('pdf'), name: 'RE-1.pdf' },
          })
        );
        expect(provider.createRemoteInvoice).not.toHaveBeenCalled();
        expect(provider.markRemoteInvoiceSent).toHaveBeenCalledWith({
          payment: expect.objectContaining({ intentID: '42' }),
        });
      });

      // Each upload is a letter of its own at the vendor, which keeps no
      // track of duplicates: what it stores is never handed over twice.
      it('does not post again a refused letter the vendor stores', async () => {
        mockPrisma.mailLog.findMany.mockResolvedValue([
          { state: MailLogState.rejected, providerLetterID: 'pingen-1' },
        ]);

        await service.postMissingInvoiceDeliveries(runDate);

        expect(letterSender.sendLetter).not.toHaveBeenCalled();
      });

      it('leaves a letter alone that someone took back at the vendor', async () => {
        mockPrisma.mailLog.findMany.mockResolvedValue([
          { state: MailLogState.canceled, providerLetterID: 'pingen-1' },
        ]);

        await service.postMissingInvoiceDeliveries(runDate);

        expect(letterSender.sendLetter).not.toHaveBeenCalled();
      });

      describe('a letter the vendor holds for someone to act on', () => {
        const nightBefore = new Date(runDate.getTime() - 20 * 60 * 60 * 1000);
        const held = (sentDate: Date) => ({
          id: 'log-held',
          state: MailLogState.actionRequired,
          providerLetterID: 'pingen-1',
          sentDate,
        });

        beforeEach(() => {
          mockPrisma.mailLog.findMany.mockResolvedValue([held(nightBefore)]);
        });

        // Someone confirms every letter there anyway: it is theirs.
        it('is left to the people at the vendor while letters are confirmed by hand', async () => {
          await service.postMissingInvoiceDeliveries(runDate);

          expect(letterSender.withdrawHeldLetter).not.toHaveBeenCalled();
          expect(letterSender.sendLetter).not.toHaveBeenCalled();
        });

        describe('while letters are printed without anyone confirming them', () => {
          beforeEach(() => {
            letterSender.sendsAutomatically.mockResolvedValue(true);
          });

          it('is replaced on a later night once the vendor let the held one go', async () => {
            letterSender.withdrawHeldLetter.mockResolvedValue('withdrawn');

            await service.postMissingInvoiceDeliveries(runDate);

            expect(letterSender.withdrawHeldLetter).toHaveBeenCalledWith(
              'log-held',
              expect.any(String)
            );
            expect(letterSender.sendLetter).toHaveBeenCalledWith(
              expect.objectContaining({
                attachment: { content: Buffer.from('pdf'), name: 'RE-1.pdf' },
              })
            );
          });

          // Recorded as not handed over yet when the held one went: whatever
          // stops the replacement, the next night posts it again.
          it('posts the replacement under the entry written with the withdrawal', async () => {
            letterSender.withdrawHeldLetter.mockResolvedValue('withdrawn');

            await service.postMissingInvoiceDeliveries(runDate);

            const [[, replacementLogId]] =
              letterSender.withdrawHeldLetter.mock.calls;

            expect(replacementLogId).toEqual(expect.any(String));
            expect(letterSender.sendLetter).toHaveBeenCalledWith(
              expect.objectContaining({ mailLogId: replacementLogId })
            );
          });

          // Fixed, sent or removed there by a person, or not given up.
          it('is not replaced when the vendor keeps it or someone dealt with it', async () => {
            letterSender.withdrawHeldLetter.mockResolvedValue('left');

            await service.postMissingInvoiceDeliveries(runDate);

            expect(letterSender.withdrawHeldLetter).toHaveBeenCalled();
            expect(letterSender.sendLetter).not.toHaveBeenCalled();
          });

          // The same pdf would be held for the same reason.
          it('is not replaced in the run that posted it', async () => {
            mockPrisma.mailLog.findMany.mockResolvedValue([
              held(new Date(runDate.getTime() + 60 * 60 * 1000)),
            ]);

            await service.postMissingInvoiceDeliveries(runDate);

            expect(letterSender.withdrawHeldLetter).not.toHaveBeenCalled();
            expect(letterSender.sendLetter).not.toHaveBeenCalled();
          });

          // Taking the held letter back first would leave the reader with
          // nothing at the vendor.
          it('is not taken back while the invoice cannot be rendered', async () => {
            provider.renderRemoteInvoice.mockRejectedValue(new Error('down'));

            await service.postMissingInvoiceDeliveries(runDate);

            expect(letterSender.withdrawHeldLetter).not.toHaveBeenCalled();
            expect(letterSender.sendLetter).not.toHaveBeenCalled();
          });

          it('is not replaced a third time', async () => {
            mockPrisma.mailLog.findMany.mockResolvedValue([
              { state: MailLogState.canceled, providerLetterID: 'pingen-a' },
              { state: MailLogState.canceled, providerLetterID: 'pingen-b' },
              held(nightBefore),
            ]);

            await service.postMissingInvoiceDeliveries(runDate);

            expect(letterSender.withdrawHeldLetter).not.toHaveBeenCalled();
            expect(letterSender.sendLetter).not.toHaveBeenCalled();
          });
        });
      });

      it('posts again after a replacement that could not be handed over', async () => {
        mockPrisma.mailLog.findMany.mockResolvedValue([
          { state: MailLogState.canceled, providerLetterID: 'pingen-1' },
          { state: MailLogState.rejected, providerLetterID: null },
        ]);

        await service.postMissingInvoiceDeliveries(runDate);

        expect(letterSender.sendLetter).toHaveBeenCalledTimes(1);
      });

      it('leaves a letter alone that got through', async () => {
        mockPrisma.mailLog.findMany.mockResolvedValue([
          { state: MailLogState.rejected },
          { state: MailLogState.submitted },
        ]);

        await service.postMissingInvoiceDeliveries(runDate);

        expect(letterSender.sendLetter).not.toHaveBeenCalled();
      });

      // The invoice went out by email while the reader was still on mail, or
      // its pdf could not be fetched that night.
      it('posts the invoice to a reader who gets letters but was never sent one', async () => {
        mockPrisma.mailLog.findMany.mockResolvedValue([]);

        await service.postMissingInvoiceDeliveries(runDate);

        expect(letterSender.sendLetter).toHaveBeenCalledWith(
          expect.objectContaining({
            attachment: { content: Buffer.from('pdf'), name: 'RE-1.pdf' },
          })
        );
      });

      it('leaves an invoice alone that was never posted and has nothing to print', async () => {
        mockPrisma.mailLog.findMany.mockResolvedValue([]);
        (mockPaymentsService as any).findByInvoiceId.mockResolvedValue([]);

        await service.postMissingInvoiceDeliveries(runDate);

        expect(letterSender.sendLetter).not.toHaveBeenCalled();
      });

      it('gives up after three refusals', async () => {
        mockPrisma.mailLog.findMany.mockResolvedValue([
          { state: MailLogState.rejected },
          { state: MailLogState.rejected },
          { state: MailLogState.rejected },
        ]);

        await service.postMissingInvoiceDeliveries(runDate);

        expect(letterSender.sendLetter).not.toHaveBeenCalled();
      });

      it('looks at no invoices while nobody gets letters', async () => {
        mockPrisma.userDeliveryPreference.findMany.mockResolvedValue([]);

        await service.postMissingInvoiceDeliveries(runDate);

        expect(
          mockSubscriptionController.findAllOpenInvoices
        ).not.toHaveBeenCalled();
      });

      // A provider outage must neither take the run down nor burn an attempt
      // on a letter without the invoice.
      it('waits for another night when the provider cannot render the invoice', async () => {
        provider.renderRemoteInvoice.mockRejectedValue(new Error('bexio down'));

        await expect(
          service.postMissingInvoiceDeliveries(runDate)
        ).resolves.toBeUndefined();

        expect(letterSender.sendLetter).not.toHaveBeenCalled();
      });

      describe('for readers on mail, when we.publish delivers the invoices', () => {
        beforeEach(() => {
          provider.deliversInvoiceItself.mockResolvedValue(false);
          mockPaymentsService.getProviders.mockReturnValue([provider]);
          mockPrisma.userDeliveryPreference.findMany.mockResolvedValue([]);
          mockPrisma.mailLog.findMany.mockResolvedValue([
            { state: MailLogState.deferred },
          ]);
        });

        it('mails the invoice-creation mail with the pdf once the provider renders it', async () => {
          await service.postMissingInvoiceDeliveries(runDate);

          expect(mockPrisma.mailLog.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
              where: {
                recipientID: 'user-1',
                mailTemplateId: 'mt-4',
                sentDate: { gte: openInvoice.createdAt },
              },
            })
          );
          expect(mockMailContext.sendComposedMail).toHaveBeenCalledWith(
            expect.objectContaining({
              mailTemplateId: 'mt-4',
              attachments: [
                {
                  filename: 'RE-1.pdf',
                  contentType: 'application/pdf',
                  content: Buffer.from('pdf'),
                },
              ],
            })
          );
          expect(letterSender.sendLetter).not.toHaveBeenCalled();
        });

        it('mails it again after the mail provider refused it', async () => {
          mockPrisma.mailLog.findMany.mockResolvedValue([
            { state: MailLogState.deferred },
            { state: MailLogState.rejected },
          ]);

          await service.postMissingInvoiceDeliveries(runDate);

          expect(mockMailContext.sendComposedMail).toHaveBeenCalledTimes(1);
        });

        // Held back by us is a deferred entry no provider ever saw; one with a
        // provider's message id is a soft bounce the provider still retries,
        // and a second invoice mail could arrive next to it.
        it('does not mail again while the mail provider still retries it', async () => {
          mockPrisma.mailLog.findMany.mockResolvedValue([
            { state: MailLogState.deferred, mailProviderMessageID: null },
            { state: MailLogState.deferred, mailProviderMessageID: 'msg-1' },
          ]);

          await service.postMissingInvoiceDeliveries(runDate);

          expect(mockPrisma.mailLog.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
              select: { state: true, mailProviderMessageID: true },
            })
          );
          expect(mockMailContext.sendComposedMail).not.toHaveBeenCalled();
        });

        it('leaves a mail alone that got through, on either channel', async () => {
          mockPrisma.mailLog.findMany.mockResolvedValue([
            { state: MailLogState.deferred },
            { state: MailLogState.dispatched },
          ]);

          await service.postMissingInvoiceDeliveries(runDate);

          expect(mockMailContext.sendComposedMail).not.toHaveBeenCalled();
        });

        // A checkout's invoice: bexio emailed it, no flow mail was ever owed.
        it('leaves an invoice alone that no mail was ever owed for', async () => {
          mockPrisma.mailLog.findMany.mockResolvedValue([]);

          await service.postMissingInvoiceDeliveries(runDate);

          expect(mockMailContext.sendComposedMail).not.toHaveBeenCalled();
        });

        it('gives up after three refusals', async () => {
          mockPrisma.mailLog.findMany.mockResolvedValue([
            { state: MailLogState.deferred },
            { state: MailLogState.rejected },
            { state: MailLogState.rejected },
            { state: MailLogState.rejected },
          ]);

          await service.postMissingInvoiceDeliveries(runDate);

          expect(mockMailContext.sendComposedMail).not.toHaveBeenCalled();
        });

        it('waits for another night when the provider still cannot render the invoice', async () => {
          provider.renderRemoteInvoice.mockRejectedValue(
            new Error('bexio down')
          );

          await expect(
            service.postMissingInvoiceDeliveries(runDate)
          ).resolves.toBeUndefined();

          expect(mockMailContext.sendComposedMail).not.toHaveBeenCalled();
        });

        // Its provider emailed the invoice; a refused cover mail must not turn
        // into a second invoice mail.
        it('leaves an invoice alone whose provider delivers it itself', async () => {
          provider.deliversInvoiceItself.mockResolvedValue(true);
          mockPaymentsService.getProviders.mockReturnValue([
            { deliversInvoiceItself: vi.fn(async () => false) },
          ]);

          await service.postMissingInvoiceDeliveries(runDate);

          expect(mockMailContext.sendComposedMail).not.toHaveBeenCalled();
        });

        it('looks at no invoices while every provider delivers its own and nobody gets letters', async () => {
          provider.deliversInvoiceItself.mockResolvedValue(true);

          await service.postMissingInvoiceDeliveries(runDate);

          expect(
            mockSubscriptionController.findAllOpenInvoices
          ).not.toHaveBeenCalled();
        });
      });

      it('runs after the invoices of a night are created', async () => {
        const post = vi
          .spyOn(service, 'postMissingInvoiceDeliveries')
          .mockResolvedValue(undefined);

        await service.execute();

        expect(post).toHaveBeenCalledWith(expect.any(Date));
      });
    });
  });

  it('Get outstanding runs on first run', async () => {
    mockPrisma.periodicJob.findFirst.mockResolvedValue(null);

    const runs = await service['getOutstandingRuns'](new Date());
    expect(runs.length).toEqual(1);
    expect(runs[0].isRetry).toBeFalsy();
    expect(runs[0].date.getTime()).toEqual(startOfDay(new Date()).getTime());
  });

  it('Get outstanding runs if for one week not run', async () => {
    mockPrisma.periodicJob.findFirst.mockResolvedValue({
      id: 'job-old',
      date: sub(new Date(), { days: 7 }),
      successfullyFinished: sub(new Date(), { days: 7 }),
      finishedWithError: null,
      tries: 1,
      error: null,
    });

    const runs = await service['getOutstandingRuns'](new Date());

    expect(runs.length).toEqual(7);
    for (const runCtr in runs) {
      expect(runs[runCtr].isRetry).toBeFalsy();
      expect(runs[runCtr].date.getTime()).toEqual(
        startOfDay(sub(new Date(), { days: 6 - parseInt(runCtr) })).getTime()
      );
    }
  });

  it('Get outstanding runs with last run has failed', async () => {
    mockPrisma.periodicJob.findFirst.mockResolvedValue({
      id: 'job-failed',
      date: sub(new Date(), { days: 3 }),
      finishedWithError: sub(new Date(), { days: 3 }),
      successfullyFinished: null,
      tries: 1,
      error: 'some error',
    });

    const runs = await service['getOutstandingRuns'](new Date());
    expect(runs.length).toEqual(4);
    const retryRun = runs.shift();
    expect(retryRun!.isRetry).toBeTruthy();
    expect(retryRun!.date).toEqual(startOfDay(sub(new Date(), { days: 3 })));
    for (const runCtr in runs) {
      expect(runs[runCtr].isRetry).toBeFalsy();
      expect(runs[runCtr].date.getTime()).toEqual(
        startOfDay(sub(new Date(), { days: 2 - parseInt(runCtr) })).getTime()
      );
    }
  });

  it('Get outstanding runs retries a run that was started longer ago than a night but never finished', async () => {
    const today = new Date();
    mockPrisma.periodicJob.findFirst.mockResolvedValue({
      id: 'job-aborted',
      date: startOfDay(sub(today, { days: 1 })),
      executionTime: sub(today, { days: 1 }),
      successfullyFinished: null,
      finishedWithError: null,
      tries: 0,
      error: null,
    });

    const runs = await service['getOutstandingRuns'](today);

    expect(runs).toEqual([
      {
        isRetry: true,
        date: startOfDay(sub(today, { days: 1 })),
        lastStartedAt: sub(today, { days: 1 }),
      },
      { isRetry: false, date: startOfDay(today) },
    ]);
  });

  it('Get outstanding runs leaves a run alone that was started recently and may still be running', async () => {
    const today = new Date();
    mockPrisma.periodicJob.findFirst.mockResolvedValue({
      id: 'job-running',
      date: startOfDay(today),
      executionTime: sub(today, { hours: 1 }),
      successfullyFinished: null,
      finishedWithError: null,
      tries: 0,
      error: null,
    });

    const runs = await service['getOutstandingRuns'](today);

    expect(runs).toEqual([]);
  });

  it('reruns an aborted night on the row it left behind and marks it successful', async () => {
    const today = new Date();
    const abortedDate = startOfDay(sub(today, { days: 1 }));
    const abortedStart = sub(today, { days: 1 });
    mockPrisma.periodicJob.findFirst.mockResolvedValue({
      id: 'job-aborted',
      date: abortedDate,
      executionTime: abortedStart,
      successfullyFinished: null,
      finishedWithError: null,
      tries: 0,
      error: null,
    });
    mockPrisma.periodicJob.updateManyAndReturn.mockImplementation(
      ({ where, data }) => [
        { id: 'job-aborted', date: where.date, tries: 0, ...data },
      ]
    );

    await service.execute(today);

    expect(mockPrisma.periodicJob.updateManyAndReturn).toHaveBeenCalledWith({
      where: {
        date: abortedDate,
        executionTime: abortedStart,
        successfullyFinished: null,
      },
      data: { executionTime: expect.any(Date) },
    });
    expect(mockPrisma.periodicJob.update).toHaveBeenCalledWith({
      where: { id: 'job-aborted' },
      data: { successfullyFinished: expect.any(Date), tries: 1 },
    });
    expect(mockPrisma.periodicJob.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.periodicJob.create).toHaveBeenCalledWith({
      data: { date: startOfDay(today), executionTime: expect.any(Date) },
    });
  });

  it('Concurrent periodic job run protection', async () => {
    mockPrisma.periodicJob.findFirst.mockResolvedValue(null);
    mockPrisma.periodicJob.findMany.mockResolvedValue([]);

    const runs = await service['getOutstandingRuns'](new Date());
    expect(await service['isAlreadyAJobRunning']()).toBeFalsy();

    mockPrisma.periodicJob.create.mockResolvedValue({
      id: 'job-1',
      date: runs[0].date,
      executionTime: new Date(),
      tries: 1,
    });

    await service['markJobStarted'](runs[0].date);

    mockPrisma.periodicJob.findMany.mockResolvedValue([{ id: 'job-1' }]);
    expect(await service['isAlreadyAJobRunning']()).toBeTruthy();

    await service['markJobFailed']('Failed with X');

    // After marking failed, runningJob is cleared but DB still shows recent job
    expect(await service['isAlreadyAJobRunning']()).toBeTruthy();

    // Simulate job older than 2 hours
    mockPrisma.periodicJob.findMany.mockResolvedValue([]);
    expect(await service['isAlreadyAJobRunning']()).toBeFalsy();

    mockPrisma.periodicJob.updateManyAndReturn.mockResolvedValue([
      {
        id: 'job-1',
        date: runs[0].date,
        executionTime: new Date(),
        tries: 2,
      },
    ]);
    await service['retryFailedJob']({
      isRetry: true,
      date: runs[0].date,
      lastStartedAt: null,
    });

    mockPrisma.periodicJob.findMany.mockResolvedValue([{ id: 'job-1' }]);
    expect(await service['isAlreadyAJobRunning']()).toBeTruthy();

    await service['markJobSuccessful']();
    expect(await service['isAlreadyAJobRunning']()).toBeTruthy();
  });

  it('random timeout for concurrent execution of periodic job', async () => {
    service['randomNumberRangeForConcurrency'] = 500;
    const timeout =
      await service['sleepForRandomIntervalToEnsureConcurrency']();
    expect(timeout).toBeLessThanOrEqual(500);
    expect(timeout).toBeGreaterThanOrEqual(0);
  });

  it('Concurrent execute', async () => {
    service['randomNumberRangeForConcurrency'] = 500;
    mockPrisma.periodicJob.findMany.mockResolvedValue([]);
    mockPrisma.periodicJob.findFirst.mockResolvedValue(null);

    await service.concurrentExecute();

    // Should have created a job for today
    expect(mockPrisma.periodicJob.create).toHaveBeenCalled();
  });

  it('Concurrent execute with already running process', async () => {
    service['randomNumberRangeForConcurrency'] = 500;

    // Simulate a recently started job
    mockPrisma.periodicJob.findMany.mockResolvedValue([
      {
        id: 'job-running',
        date: new Date(),
        executionTime: new Date(),
      },
    ]);

    await service.concurrentExecute();

    // Should not have created a new job since one is already running
    expect(mockPrisma.periodicJob.create).not.toHaveBeenCalled();
  });

  it('Mark job as successful while now job runs', async () => {
    try {
      await service['markJobSuccessful']();
      throw new Error('Expected to throw');
    } catch (e) {
      expect((e as Error).toString()).toEqual(
        'Error: Try to make a job as successful while none is running!'
      );
    }
  });

  it('Mark job as failed while now job runs', async () => {
    try {
      await service['markJobFailed']('error');
      throw new Error('Expected to throw');
    } catch (e) {
      expect((e as Error).toString()).toEqual(
        'Error: Try to make a job as failed while none is running!'
      );
    }
  });

  it('Invoice creation missing invoice creation or invoice deletion object', async () => {
    // Set up flows without INVOICE_CREATION for a specific member plan
    mockPrisma.subscriptionFlow.findMany.mockResolvedValue([
      {
        id: 'default-flow',
        default: true,
        memberPlanId: null,
        autoRenewal: [],
        legacy: [true, false],
        periodicities: [],
        paymentMethods: [],
        intervals: [
          {
            id: 'interval-deactivation-unpaid',
            event: SubscriptionEvent.DEACTIVATION_UNPAID,
            daysAwayFromEnding: 5,
            mailTemplate: null,
          },
        ],
      },
      {
        id: 'specific-flow',
        default: false,
        memberPlanId: 'mp-1',
        autoRenewal: [true],
        legacy: [true, false],
        periodicities: [PaymentPeriodicity.biannual],
        paymentMethods: [{ id: 'pm-1' }],
        intervals: [],
      },
    ]);

    const runDate = startOfDay(new Date());
    const pjo: any = {
      date: runDate,
    };
    const invoice: any = {
      memberPlanID: 'mp-1',
      paymentMethodID: 'pm-1',
      autoRenew: true,
      paymentPeriodicity: PaymentPeriodicity.biannual,
    };

    try {
      await service['createInvoice'](pjo, invoice);
      throw new Error('Expected to throw');
    } catch (e) {
      expect((e as Error).toString()).toEqual(
        'NotFoundException: No invoice creation found!'
      );
    }

    // Add INVOICE_CREATION interval but no DEACTIVATION_UNPAID
    mockPrisma.subscriptionFlow.findMany.mockResolvedValue([
      {
        id: 'default-flow',
        default: true,
        memberPlanId: null,
        autoRenewal: [],
        legacy: [true, false],
        periodicities: [],
        paymentMethods: [],
        intervals: [],
      },
      {
        id: 'specific-flow',
        default: false,
        memberPlanId: 'mp-1',
        autoRenewal: [true],
        legacy: [true, false],
        periodicities: [PaymentPeriodicity.biannual],
        paymentMethods: [{ id: 'pm-1' }],
        intervals: [
          {
            id: 'interval-ic',
            event: SubscriptionEvent.INVOICE_CREATION,
            daysAwayFromEnding: -10,
            mailTemplate: null,
          },
        ],
      },
    ]);

    try {
      await service['createInvoice'](pjo, invoice);
      throw new Error('Expected to throw');
    } catch (e) {
      expect((e as Error).toString()).toEqual(
        'NotFoundException: No invoice deactivation event found!'
      );
    }

    // Add both INVOICE_CREATION and DEACTIVATION_UNPAID
    mockPrisma.subscriptionFlow.findMany.mockResolvedValue([
      {
        id: 'default-flow',
        default: true,
        memberPlanId: null,
        autoRenewal: [],
        legacy: [true, false],
        periodicities: [],
        paymentMethods: [],
        intervals: [],
      },
      {
        id: 'specific-flow',
        default: false,
        memberPlanId: 'mp-1',
        autoRenewal: [true],
        legacy: [true, false],
        periodicities: [PaymentPeriodicity.biannual],
        paymentMethods: [{ id: 'pm-1' }],
        intervals: [
          {
            id: 'interval-ic',
            event: SubscriptionEvent.INVOICE_CREATION,
            daysAwayFromEnding: -10,
            mailTemplate: null,
          },
          {
            id: 'interval-du',
            event: SubscriptionEvent.DEACTIVATION_UNPAID,
            daysAwayFromEnding: null,
            mailTemplate: null,
          },
        ],
      },
    ]);

    invoice.paidUntil = add(runDate, { days: 11 });
    mockSubscriptionController.createInvoice.mockResolvedValue({
      id: 'inv-1',
    });
    const skipped = await service['createInvoice'](pjo, invoice);
    expect(skipped).toBe('notDue');
    expect(mockSubscriptionController.createInvoice).not.toHaveBeenCalled();

    // When paidUntil is within range, invoice should be created
    invoice.paidUntil = add(runDate, { days: 10, seconds: -10 });
    await service['createInvoice'](pjo, invoice);
    expect(mockSubscriptionController.createInvoice).toHaveBeenCalledTimes(1);
    // No mail sent because mailTemplate is null in the flow
    expect(mockMailContext.sendComposedMail).not.toHaveBeenCalled();

    invoice.paidUntil = add(runDate, { days: 9 });
    await service['createInvoice'](pjo, invoice);
    expect(mockSubscriptionController.createInvoice).toHaveBeenCalledTimes(2);
  });

  it('Charge Invoice missing subscription', async () => {
    const pjo: any = {};
    const invoice: any = {};
    try {
      await service['chargeInvoice'](pjo, invoice);
      throw new Error('Expected to throw');
    } catch (e) {
      expect((e as Error).toString()).toEqual(
        'Error: Invoice undefined has no subscription assigned!'
      );
    }
  });

  it('Deactivate subscription missing invoice deletion object', async () => {
    // Set up flows with a specific flow that has no DEACTIVATION_UNPAID
    mockPrisma.subscriptionFlow.findMany.mockResolvedValue([
      {
        id: 'default-flow',
        default: true,
        memberPlanId: null,
        autoRenewal: [],
        legacy: [true, false],
        periodicities: [],
        paymentMethods: [],
        intervals: [],
      },
      {
        id: 'specific-flow',
        default: false,
        memberPlanId: 'mp-2',
        autoRenewal: [true],
        legacy: [true, false],
        periodicities: [PaymentPeriodicity.biannual],
        paymentMethods: [{ id: 'pm-2' }],
        intervals: [],
      },
    ]);

    const runDate = startOfDay(new Date());
    const pjo: any = {
      date: runDate,
    };
    const invoice: any = {
      id: 100,
    };

    try {
      await service['deactivateSubscriptionByInvoice'](pjo, invoice);
      throw new Error('Expected to throw');
    } catch (e) {
      expect((e as Error).toString()).toMatchInlineSnapshot(
        `"BadRequestException: Invoice 100 has no subscription assigned!"`
      );
    }

    invoice.subscription = {
      memberPlanID: 'mp-2',
      paymentMethodID: 'pm-2',
      autoRenew: true,
      paymentPeriodicity: PaymentPeriodicity.biannual,
    };

    try {
      await service['deactivateSubscriptionByInvoice'](pjo, invoice);
      throw new Error('Expected to throw');
    } catch (e) {
      expect((e as Error).toString()).toEqual(
        'NotFoundException: No subscription deactivation found!'
      );
    }
  });

  it('checkStateOfOpenInvoices should call checkInvoiceState for each open invoice', async () => {
    const openInvoices = [
      {
        id: 'inv1',
        subscription: {
          id: 'sub1',
          paymentMethod: {},
          memberPlan: {},
          user: {},
        },
        items: [],
        subscriptionPeriods: [],
      },
      {
        id: 'inv2',
        subscription: {
          id: 'sub2',
          paymentMethod: {},
          memberPlan: {},
          user: {},
        },
        items: [],
        subscriptionPeriods: [],
      },
    ];
    mockSubscriptionController.findAllOpenInvoices.mockResolvedValue(
      openInvoices
    );
    mockSubscriptionController.checkInvoiceState.mockResolvedValue(undefined);

    await service['checkStateOfOpenInvoices']();

    expect(mockSubscriptionController.findAllOpenInvoices).toHaveBeenCalled();
    expect(mockSubscriptionController.checkInvoiceState).toHaveBeenCalledTimes(
      openInvoices.length
    );
    expect(mockSubscriptionController.checkInvoiceState).toHaveBeenCalledWith(
      openInvoices[0]
    );
    expect(mockSubscriptionController.checkInvoiceState).toHaveBeenCalledWith(
      openInvoices[1]
    );
  });

  it('should throw if invoice has no subscription', async () => {
    const openInvoices = [
      {
        id: 'inv1',
        subscription: null,
        items: [],
        subscriptionPeriods: [],
      },
    ];
    mockSubscriptionController.findAllOpenInvoices.mockResolvedValue(
      openInvoices
    );
    mockSubscriptionController.checkInvoiceState.mockResolvedValue(undefined);

    await expect(service['checkStateOfOpenInvoices']()).rejects.toThrow(
      /Invoice inv1 has no subscription assigned!/
    );
  });

  it('checkInvoiceState should call subscriptionController.checkInvoiceState with the correct invoice', async () => {
    const invoice = {
      id: 'invoice1',
      subscription: {
        id: 'sub1',
        paymentMethod: {},
        memberPlan: {},
        user: {},
      },
      items: [],
      subscriptionPeriods: [],
    } as any;

    mockSubscriptionController.checkInvoiceState.mockResolvedValue(undefined);

    await service['checkInvoiceState'](invoice);

    expect(mockSubscriptionController.checkInvoiceState).toHaveBeenCalledWith(
      invoice
    );
  });

  it('checkInvoiceState should throw if invoice has no subscription', async () => {
    const invoice = {
      id: 'invoice2',
      subscription: null,
      items: [],
      subscriptionPeriods: [],
    } as any;

    await expect(service['checkInvoiceState'](invoice)).rejects.toThrow(
      `Invoice ${invoice.id} has no subscription assigned!`
    );
  });
  describe('the job log of a run', () => {
    const recordedSteps = () =>
      mockPrisma.periodicJobStep.create.mock.calls.map(
        ([{ data }]: [{ data: Record<string, unknown> }]) => data
      );

    it('records each step of the run on the job', async () => {
      await service.execute(new Date('2026-11-07T03:00:00Z'));

      expect(recordedSteps().map(step => [step.key, step.status])).toEqual([
        ['customMails', 'ok'],
        ['invoiceStates', 'ok'],
        ['invoiceCreation', 'ok'],
        ['invoiceLetters', 'ok'],
        ['paymentMethodChanges', 'ok'],
        ['charging', 'ok'],
        ['deactivationUnpaid', 'ok'],
        ['deactivationNotRenewed', 'ok'],
      ]);
      expect(recordedSteps()[0]).toEqual(
        expect.objectContaining({
          periodicJobId: 'job-1',
          startedAt: expect.any(Date),
          finishedAt: expect.any(Date),
        })
      );
    });

    it('records the step that failed, with why, and none after it', async () => {
      mockSubscriptionController.findAllOpenInvoices.mockResolvedValue([
        { id: 'inv-1', subscription: { id: 'sub-1' } },
      ]);
      mockSubscriptionController.checkInvoiceState.mockRejectedValue({
        code: 401,
        message: { message: 'Unauthorized' },
      });

      await expect(service.execute()).rejects.toThrow();

      expect(recordedSteps().map(step => [step.key, step.status])).toEqual([
        ['customMails', 'ok'],
        ['invoiceStates', 'error'],
      ]);
      expect(recordedSteps()[1].error).toContain(
        'Checking the state of invoice inv-1 failed: 401 Unauthorized'
      );
    });

    // A provider that refuses an invoice leaves nothing behind for the next
    // run to retry, so the run goes on; but the log has to say so: on
    // 23.11.2026 bexio refused every renewal and the step still read «OK».
    describe('the invoices it created', () => {
      const invoiceCreationStep = () =>
        recordedSteps().find(step => step.key === 'invoiceCreation');

      beforeEach(() => {
        mockSubscriptionController.getActiveSubscriptionsWithoutInvoice.mockResolvedValue(
          [{ id: 'sub-1' }, { id: 'sub-2' }, { id: 'sub-3' }, { id: 'sub-4' }]
        );
      });

      it('counts the invoices it created', async () => {
        vi.spyOn(service as any, 'createInvoice')
          .mockResolvedValueOnce('created')
          .mockResolvedValueOnce('created')
          .mockResolvedValueOnce('notDue')
          .mockResolvedValueOnce('created');

        await service.execute(new Date('2026-11-23T03:00:00Z'));

        expect(invoiceCreationStep()).toEqual(
          expect.objectContaining({
            status: 'ok',
            counts: { created: 3, failed: 0 },
          })
        );
        expect(invoiceCreationStep()?.error).toBeUndefined();
      });

      it('warns when the payment provider refused invoices, with how many and why', async () => {
        vi.spyOn(service as any, 'createInvoice')
          .mockResolvedValueOnce('created')
          .mockResolvedValueOnce({
            failed:
              'Bexio failed while creating the invoice for invoice inv-2: 422 account',
          })
          .mockResolvedValueOnce('notDue')
          .mockResolvedValueOnce({ failed: 'Bexio failed: 429' });

        await service.execute(new Date('2026-11-23T03:00:00Z'));

        expect(invoiceCreationStep()).toEqual(
          expect.objectContaining({
            status: 'warning',
            counts: { created: 1, failed: 2 },
          })
        );
        expect(invoiceCreationStep()?.error).toBe(
          '2 of 3 invoices could not be created at the payment provider, e.g. Bexio failed while creating the invoice for invoice inv-2: 422 account'
        );
        // the rest of the night still runs
        expect(recordedSteps().map(step => step.key)).toContain(
          'deactivationNotRenewed'
        );
      });
    });

    it('records a step of the night on the newest job', async () => {
      mockPrisma.periodicJob.findFirst.mockResolvedValue({ id: 'job-9' });
      const startedAt = new Date('2026-11-07T04:00:00Z');
      const finishedAt = new Date('2026-11-07T04:02:00Z');

      await service.recordNightStep({
        key: 'bexioContactSync',
        status: 'warning',
        counts: { readers: 1821, pushed: 1814, failed: 7 },
        error: '422 mail is invalid',
        startedAt,
        finishedAt,
      });

      expect(mockPrisma.periodicJob.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ orderBy: { date: 'desc' } })
      );
      expect(recordedSteps()).toEqual([
        {
          periodicJobId: 'job-9',
          key: 'bexioContactSync',
          status: 'warning',
          counts: { readers: 1821, pushed: 1814, failed: 7 },
          error: '422 mail is invalid',
          startedAt,
          finishedAt,
        },
      ]);
    });

    it('drops a step of the night when no job has ever run', async () => {
      mockPrisma.periodicJob.findFirst.mockResolvedValue(null);

      await service.recordNightStep({
        key: 'emailQuality',
        status: 'ok',
        startedAt: new Date(),
        finishedAt: new Date(),
      });

      expect(mockPrisma.periodicJobStep.create).not.toHaveBeenCalled();
    });
  });

  describe('a run that fails', () => {
    const unauthorized = { code: 401, message: { message: 'Unauthorized' } };
    const user = { id: 'user-1', email: 'dev-mail@test.wepublish.com' };
    const subscription = {
      id: 'sub-1',
      memberPlanID: 'plan-yearly',
      paymentMethodID: 'stripe',
      paymentPeriodicity: PaymentPeriodicity.yearly,
      paidUntil: add(new Date(), { days: 13 }),
      autoRenew: true,
      monthlyAmount: 200,
      currency: Currency.CHF,
      user,
      memberPlan: { name: 'yearly', slug: 'yearly' },
      periods: [],
    };
    const invoice = {
      id: 'inv-1',
      dueAt: new Date(),
      paidAt: null,
      canceledAt: null,
      items: [],
      subscriptionPeriods: [],
      subscription,
    };

    it.each([
      [
        'Sending custom mails for subscription sub-1 failed',
        () => {
          mockPrisma.subscription.findMany.mockResolvedValueOnce([
            { ...subscription, paidUntil: add(new Date(), { days: 15 }) },
          ]);
          mockPrisma.invoice.findMany.mockRejectedValueOnce(unauthorized);
        },
      ],
      [
        'Checking the state of invoice inv-1 failed',
        () => {
          mockSubscriptionController.findAllOpenInvoices.mockResolvedValue([
            invoice,
          ]);
          mockSubscriptionController.checkInvoiceState.mockRejectedValue(
            unauthorized
          );
        },
      ],
      [
        'Creating the invoice for subscription sub-1 failed',
        () => {
          mockSubscriptionController.getActiveSubscriptionsWithoutInvoice.mockResolvedValue(
            [subscription]
          );
          mockSubscriptionController.createInvoice.mockRejectedValue(
            unauthorized
          );
        },
      ],
      [
        'Charging invoice inv-1 failed',
        () => {
          mockSubscriptionController.findUnpaidDueInvoices.mockResolvedValue([
            invoice,
          ]);
          mockSubscriptionController.chargeInvoice.mockRejectedValue(
            unauthorized
          );
        },
      ],
      [
        'Deactivating subscription sub-1 for unpaid invoice inv-1 failed',
        () => {
          mockSubscriptionController.findUnpaidScheduledForDeactivationInvoices.mockResolvedValue(
            [invoice]
          );
          mockSubscriptionController.deactivateSubscription.mockRejectedValue(
            unauthorized
          );
        },
      ],
    ])('says what it was doing: %s', async (context, failOnce) => {
      failOnce();

      await expect(service.execute()).rejects.toThrow(
        `${context}: 401 Unauthorized`
      );
      expect(mockPrisma.periodicJob.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            error: expect.stringContaining(`${context}: 401 Unauthorized`),
          }),
        })
      );
    });
  });

  describe('retrying a failed run from the editor', () => {
    type JobRow = {
      id: string;
      date: Date;
      executionTime: Date | null;
      successfullyFinished: Date | null;
      finishedWithError: Date | null;
      tries: number;
      error: string | null;
    };

    const dbDate = (day: Date) =>
      new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()));
    const daysAgo = (days: number) => startOfDay(sub(new Date(), { days }));
    const minutesAgo = (minutes: number) => sub(new Date(), { minutes });

    let rows: JobRow[];
    let otherPod: PeriodicJobService;

    const matches = (row: JobRow, where: Partial<JobRow>) =>
      Object.entries(where).every(([field, expected]) => {
        const actual = row[field as keyof JobRow];

        return expected instanceof Date ?
            actual instanceof Date && actual.getTime() === expected.getTime()
          : actual === expected;
      });

    const seed = (row: Partial<JobRow> & { date: Date }) => {
      rows.push({
        id: `job-${rows.length + 1}`,
        executionTime: null,
        successfullyFinished: null,
        finishedWithError: null,
        tries: 1,
        error: null,
        ...row,
        date: dbDate(row.date),
      });
    };

    const failedNight = (day: Date) =>
      seed({
        date: day,
        executionTime: set(day, { hours: 3 }),
        finishedWithError: set(day, { hours: 3, minutes: 5 }),
        error: 'provider down',
      });

    const startPod = (podLocks: Locks = locks) =>
      new PeriodicJobService(
        mockPrisma as unknown as PrismaClient,
        mockMailContext as unknown as MailContext,
        mockSubscriptionController as unknown as SubscriptionService,
        mockPaymentsService as unknown as PaymentsService,
        mockInvoicePaidNotifier as unknown as InvoicePaidNotifier,
        podLocks as unknown as DistributedLocks,
        mockPaymentMethodChanges as unknown as PaymentMethodChangeService,
        new InvoiceDeliveryService(
          mockPrisma as unknown as PrismaClient,
          mockMailContext as unknown as MailContext,
          mockPaymentsService as unknown as PaymentsService
        )
      );

    const holdFirstRun = () => {
      let finish = () => undefined as void;
      const held = new Promise<never[]>(resolve => {
        finish = () => resolve([]);
      });
      mockSubscriptionController.findAllOpenInvoices.mockImplementationOnce(
        () => held
      );

      return finish;
    };

    const lockReleased = () =>
      vi.waitFor(() => expect(locks.held.size).toBe(0));

    const allRunsFinished = () =>
      vi.waitFor(() =>
        expect(rows.every(row => row.successfullyFinished)).toBe(true)
      );

    beforeEach(() => {
      rows = [];

      Object.assign(mockPrisma.periodicJob, {
        findFirst: vi.fn(async () => {
          const [latest] = [...rows].sort(
            (a, b) => b.date.getTime() - a.date.getTime()
          );

          return latest ? { ...latest } : null;
        }),
        create: vi.fn(
          async ({
            data,
          }: {
            data: Pick<JobRow, 'date'> & Partial<JobRow>;
          }) => {
            if (rows.some(row => row.date.getTime() === data.date.getTime())) {
              throw Object.assign(new Error('Unique constraint failed'), {
                code: 'P2002',
              });
            }

            const row: JobRow = {
              id: `job-${rows.length + 1}`,
              date: data.date,
              executionTime: data.executionTime ?? null,
              successfullyFinished: null,
              finishedWithError: null,
              tries: 0,
              error: null,
            };
            rows.push(row);

            return { ...row };
          }
        ),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: Partial<JobRow>;
            data: Partial<JobRow>;
          }) => {
            const row = rows.find(candidate => matches(candidate, where));

            if (!row) {
              throw Object.assign(new Error('Record to update not found'), {
                code: 'P2025',
              });
            }

            return { ...Object.assign(row, data) };
          }
        ),
        updateManyAndReturn: vi.fn(
          async ({
            where,
            data,
          }: {
            where: Partial<JobRow>;
            data: Partial<JobRow>;
          }) =>
            rows
              .filter(row => matches(row, where))
              .map(row => ({ ...Object.assign(row, data) }))
        ),
      });

      otherPod = startPod();
    });

    it("drops the failed try's steps before the retry records its own", async () => {
      failedNight(daysAgo(1));

      await service.retryAndCatchUp();
      await lockReleased();

      expect(mockPrisma.periodicJobStep.deleteMany).toHaveBeenCalledWith({
        where: {
          periodicJobId: 'job-1',
          key: { in: expect.arrayContaining(['customMails', 'charging']) },
        },
      });
    });

    it('retries the failed night and then runs every night up to today', async () => {
      failedNight(daysAgo(2));

      await service.retryAndCatchUp();
      await lockReleased();

      expect(rows.map(row => [row.date, !!row.successfullyFinished])).toEqual([
        [dbDate(daysAgo(2)), true],
        [dbDate(daysAgo(1)), true],
        [dbDate(daysAgo(0)), true],
      ]);
    });

    it('answers as soon as the failed night is taken over and reports it as running until done', async () => {
      failedNight(daysAgo(1));
      const finish = holdFirstRun();

      const job = await service.retryAndCatchUp();

      expect(job.date).toEqual(dbDate(daysAgo(1)));
      await expect(otherPod.isRunning(job)).resolves.toBe(true);

      finish();
      await lockReleased();

      await expect(otherPod.isRunning(rows[0])).resolves.toBe(false);
    });

    it.each([
      ['the nightly run', (pod: PeriodicJobService) => pod.execute()],
      [
        'a retry started from the editor',
        (pod: PeriodicJobService) => pod.retryAndCatchUp(),
      ],
    ])(
      'refuses a second run while %s is going on on another pod',
      async (_, startRun) => {
        failedNight(daysAgo(1));
        const finish = holdFirstRun();
        const running = startRun(otherPod);
        await vi.waitFor(() => expect(locks.held.size).toBe(1));

        await expect(service.retryAndCatchUp()).rejects.toBeInstanceOf(
          ConflictException
        );

        finish();
        await running;
        await lockReleased();
      }
    );

    it('keeps the nightly run away while a retry started from the editor goes on on another pod', async () => {
      failedNight(daysAgo(1));
      const finish = holdFirstRun();
      await otherPod.retryAndCatchUp();

      await service.execute();

      expect(rows).toHaveLength(1);
      finish();
      await lockReleased();
      expect(rows).toHaveLength(2);
    });

    it.each([
      [
        'the last night succeeded',
        () =>
          seed({
            date: daysAgo(1),
            executionTime: daysAgo(1),
            successfullyFinished: daysAgo(1),
          }),
      ],
      ['no night ran yet', () => undefined],
    ])('refuses when %s and frees the lock again', async (_, seedJobs) => {
      seedJobs();

      await expect(service.retryAndCatchUp()).rejects.toBeInstanceOf(
        BadRequestException
      );
      expect(locks.held.size).toBe(0);
    });

    it('lets only one of two pods through when both retry at the same moment', async () => {
      failedNight(daysAgo(1));

      const results = await Promise.allSettled([
        service.retryAndCatchUp(),
        otherPod.retryAndCatchUp(),
      ]);
      await lockReleased();

      expect(results.map(result => result.status).sort()).toEqual([
        'fulfilled',
        'rejected',
      ]);
      expect(
        results.find(
          (result): result is PromiseRejectedResult =>
            result.status === 'rejected'
        )?.reason
      ).toBeInstanceOf(ConflictException);
      expect(rows.map(row => row.date)).toEqual([
        dbDate(daysAgo(1)),
        dbDate(daysAgo(0)),
      ]);
    });

    it('takes over a run whose pod died as soon as its lock ran out', async () => {
      seed({ date: daysAgo(0), executionTime: minutesAgo(5), tries: 0 });

      await expect(service.isRunning(rows[0])).resolves.toBe(false);
      const job = await service.retryAndCatchUp();
      await lockReleased();

      expect(job.date).toEqual(dbDate(daysAgo(0)));
      expect(rows).toHaveLength(1);
      expect(rows[0].successfullyFinished).toBeTruthy();
    });

    it('stops before the next night once it lost its lock', async () => {
      failedNight(daysAgo(2));
      const finish = holdFirstRun();
      await service.retryAndCatchUp();

      [...locks.held.values()][0].lost = true;
      finish();
      await lockReleased();

      expect(rows).toHaveLength(1);
      expect(rows[0].successfullyFinished).toBeTruthy();
    });

    it('keeps the nightly run from taking over a failed night another pod has just claimed', async () => {
      failedNight(daysAgo(1));
      const [failedRun] = await otherPod['getOutstandingRuns'](new Date());

      await service.retryAndCatchUp();

      await expect(
        otherPod['retryFailedJob'](failedRun as never)
      ).rejects.toBeInstanceOf(ConflictException);
      await lockReleased();
    });

    describe('running today again for a load test', () => {
      beforeEach(() => {
        Object.assign(mockPrisma.periodicJob, {
          upsert: vi.fn(
            async ({
              where,
              create,
              update,
            }: {
              where: Pick<JobRow, 'date'>;
              create: Pick<JobRow, 'date'> & Partial<JobRow>;
              update: Partial<JobRow>;
            }) => {
              const row = rows.find(candidate => matches(candidate, where));

              if (row) {
                return { ...Object.assign(row, update) };
              }

              const created: JobRow = {
                id: `job-${rows.length + 1}`,
                executionTime: null,
                successfullyFinished: null,
                finishedWithError: null,
                tries: 0,
                error: null,
                ...create,
              };
              rows.push(created);

              return { ...created };
            }
          ),
        });
      });

      it("runs today's job again although tonight's run succeeded", async () => {
        const tonight = minutesAgo(5);
        seed({
          date: daysAgo(0),
          executionTime: tonight,
          successfullyFinished: tonight,
        });

        const job = await service.runTodayNow();
        await lockReleased();

        expect(job.date).toEqual(dbDate(daysAgo(0)));
        expect(rows).toHaveLength(1);
        expect(rows[0].executionTime!.getTime()).toBeGreaterThan(
          tonight.getTime()
        );
        expect(rows[0].successfullyFinished!.getTime()).toBeGreaterThan(
          tonight.getTime()
        );
        expect(
          mockSubscriptionController.getActiveSubscriptionsWithoutInvoice
        ).toHaveBeenCalled();
      });

      it("creates today's run when none ran yet", async () => {
        await service.runTodayNow();
        await lockReleased();

        expect(rows.map(row => [row.date, !!row.successfullyFinished])).toEqual(
          [[dbDate(daysAgo(0)), true]]
        );
      });

      it('answers before the run is done and reports it as running', async () => {
        const finish = holdFirstRun();

        const job = await service.runTodayNow();

        await expect(otherPod.isRunning(job)).resolves.toBe(true);
        finish();
        await lockReleased();
      });

      it('refuses while another run is going on', async () => {
        failedNight(daysAgo(1));
        const finish = holdFirstRun();
        await otherPod.retryAndCatchUp();

        await expect(service.runTodayNow()).rejects.toBeInstanceOf(
          ConflictException
        );

        finish();
        await lockReleased();
      });
    });

    describe('without Dragonfly', () => {
      it('refuses while the last run started recently and has not finished', async () => {
        const pod = startPod(createLocksWithoutDragonfly());
        seed({
          date: daysAgo(1),
          executionTime: minutesAgo(10),
          finishedWithError: minutesAgo(600),
          error: 'provider down',
        });

        await expect(pod.isRunning(rows[0])).resolves.toBe(true);
        await expect(pod.retryAndCatchUp()).rejects.toBeInstanceOf(
          ConflictException
        );
      });

      it('still lets only one of two pods through', async () => {
        const first = startPod(createLocksWithoutDragonfly());
        const second = startPod(createLocksWithoutDragonfly());
        failedNight(daysAgo(1));

        const results = await Promise.allSettled([
          first.retryAndCatchUp(),
          second.retryAndCatchUp(),
        ]);
        await allRunsFinished();

        expect(results.map(result => result.status).sort()).toEqual([
          'fulfilled',
          'rejected',
        ]);
        expect(rows).toHaveLength(2);
      });

      it('refuses while Dragonfly is configured but unreachable', async () => {
        const pod = startPod(createLocksWithoutDragonfly('unavailable'));
        failedNight(daysAgo(1));

        await expect(pod.retryAndCatchUp()).rejects.toBeInstanceOf(
          ServiceUnavailableException
        );
        expect(
          mockPrisma.periodicJob.updateManyAndReturn
        ).not.toHaveBeenCalled();
      });
    });
  });

  describe('isPeriodicJobRunning', () => {
    const now = new Date();
    const ago = (minutes: number) => sub(now, { minutes });

    it.each([
      ['started and not finished yet', { executionTime: ago(10) }, true],
      [
        'started again after it failed',
        { executionTime: ago(10), finishedWithError: ago(600) },
        true,
      ],
      ['failed', { executionTime: ago(60), finishedWithError: ago(55) }, false],
      [
        'successful',
        { executionTime: ago(60), successfullyFinished: ago(55) },
        false,
      ],
      [
        'successful after a retry',
        {
          executionTime: ago(30),
          finishedWithError: ago(600),
          successfullyFinished: ago(20),
        },
        false,
      ],
      [
        'started longer ago than a night and never finished',
        { executionTime: sub(now, { hours: 13 }) },
        false,
      ],
      ['never started', {}, false],
    ])('%s', (_, job, running) => {
      expect(isPeriodicJobRunning(job, now.getTime())).toBe(running);
    });
  });
});
