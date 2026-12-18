import { Test, TestingModule } from '@nestjs/testing';
import { PaymentPeriodicity, PrismaClient } from '@prisma/client';
import { UserSubscriptionService } from './user-subscription.service';
import {
  GoodieService,
  MemberContextService,
  DiscountCodeDataloader,
  DiscountCodeService,
  SubscriptionService,
} from '@wepublish/membership/api';
import { PaymentsService } from '@wepublish/payment/api';
import {
  MemberPlanDataloader,
  MemberPlanService,
} from '@wepublish/member-plan/api';
import type { Mock } from 'vitest';

describe('UserSubscriptionService', () => {
  let service: UserSubscriptionService;

  let prismaMock: {
    discountCode: { findUnique: Mock };
    paymentMethod: { findFirst: Mock; findUnique: Mock };
    subscription: { findUnique: Mock; update: Mock };
    settingPaymentProvider: { findMany: Mock };
    invoice: { findMany: Mock };
    printIssue: { findMany: Mock; findFirst: Mock };
  };

  let memberContextMock: {
    validateInputParamsCreateSubscription: Mock;
    validateSubscriptionPaymentConfiguration: Mock;
    processSubscriptionProperties: Mock;
    createSubscription: Mock;
    deactivateSubscription: Mock;
    handleSubscriptionChange: Mock;
    renewSubscriptionForUser: Mock;
  };

  let memberPlanDataloaderMock: {
    load: Mock;
  };

  let discountCodeDataloaderMock: {
    prime: Mock;
  };

  let paymentsMock: {
    createPaymentWithProvider: Mock;
    getProviders: Mock;
  };

  let subscriptionServiceMock: {
    reactivateSubscription: Mock;
  };

  let goodieServiceMock: {
    getValidGoodie: Mock;
  };

  beforeAll(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-01-01'));
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  beforeAll(async () => {
    prismaMock = {
      discountCode: { findUnique: vi.fn() },
      paymentMethod: {
        findFirst: vi.fn().mockResolvedValue({ id: 'paymentMethodId' }),
        findUnique: vi.fn(),
      },
      subscription: { findUnique: vi.fn(), update: vi.fn() },
      settingPaymentProvider: { findMany: vi.fn().mockResolvedValue([]) },
      invoice: { findMany: vi.fn().mockResolvedValue([]) },
      printIssue: {
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };

    memberContextMock = {
      validateInputParamsCreateSubscription: vi
        .fn()
        .mockResolvedValue(undefined),
      validateSubscriptionPaymentConfiguration: vi
        .fn()
        .mockResolvedValue(undefined),
      processSubscriptionProperties: vi.fn().mockResolvedValue([]),
      createSubscription: vi.fn().mockResolvedValue({
        subscription: { id: 'subscriptionId' },
        invoice: { id: 'invoiceId' },
      }),
      deactivateSubscription: vi.fn().mockResolvedValue(undefined),
      handleSubscriptionChange: vi.fn().mockResolvedValue({}),
      renewSubscriptionForUser: vi.fn().mockResolvedValue({ id: 'invoiceId' }),
    };

    memberPlanDataloaderMock = {
      load: vi.fn().mockResolvedValue({
        id: 'memberPlanId',
        active: true,
        extendable: true,
        periodicityPricing: [
          { periodicity: PaymentPeriodicity.monthly, amountMin: 0 },
        ],
      }),
    };

    discountCodeDataloaderMock = {
      prime: vi.fn(),
    };

    paymentsMock = {
      createPaymentWithProvider: vi.fn().mockResolvedValue({}),
      getProviders: vi.fn().mockReturnValue([]),
    };

    subscriptionServiceMock = {
      reactivateSubscription: vi.fn(),
    };

    goodieServiceMock = {
      getValidGoodie: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserSubscriptionService,
        { provide: MemberContextService, useValue: memberContextMock },
        {
          provide: DiscountCodeDataloader,
          useValue: discountCodeDataloaderMock,
        },
        DiscountCodeService,
        { provide: MemberPlanDataloader, useValue: memberPlanDataloaderMock },
        {
          provide: MemberPlanService,
          useValue: { getMemberPlanBySlug: vi.fn() },
        },
        { provide: PaymentsService, useValue: paymentsMock },
        { provide: GoodieService, useValue: goodieServiceMock },
        { provide: PrismaClient, useValue: prismaMock },
        { provide: SubscriptionService, useValue: subscriptionServiceMock },
      ],
    }).compile();

    service = module.get<UserSubscriptionService>(UserSubscriptionService);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    memberContextMock.validateInputParamsCreateSubscription.mockResolvedValue(
      undefined
    );
    memberContextMock.validateSubscriptionPaymentConfiguration.mockResolvedValue(
      undefined
    );
    memberContextMock.processSubscriptionProperties.mockResolvedValue([]);
    memberContextMock.createSubscription.mockResolvedValue({
      subscription: { id: 'subscriptionId' },
      invoice: { id: 'invoiceId' },
    });
    memberPlanDataloaderMock.load.mockResolvedValue({
      id: 'memberPlanId',
      active: true,
      extendable: true,
      periodicityPricing: [
        { periodicity: PaymentPeriodicity.monthly, amountMin: 0 },
      ],
    });
    prismaMock.paymentMethod.findFirst.mockResolvedValue({
      id: 'paymentMethodId',
    });
    paymentsMock.createPaymentWithProvider.mockResolvedValue({});
    prismaMock.settingPaymentProvider.findMany.mockResolvedValue([]);
  });

  describe('createSubscription', () => {
    const baseArgs = {
      memberPlanID: 'memberPlanId',
      autoRenew: true,
      paymentPeriodicity: PaymentPeriodicity.monthly,
      monthlyAmount: 100,
      paymentMethodID: 'paymentMethodId',
    };

    const validDiscountCode = {
      id: 'discountCodeId',
      discountPercent: 20,
      validFrom: new Date('2024-01-01'),
      validTo: new Date('2026-01-01'),
    };

    describe('happy path', () => {
      it('should create subscription without discountCode and pass no discount', async () => {
        await service.createSubscription('userId', baseArgs);

        expect(memberContextMock.createSubscription).toHaveBeenCalledWith(
          expect.objectContaining({
            discount: undefined,
            discountCodeId: undefined,
          })
        );
      });

      it('validates a chosen goodie against the member plan and the payment periodicity', async () => {
        await service.createSubscription('userId', {
          ...baseArgs,
          paymentPeriodicity: PaymentPeriodicity.yearly,
          goodieId: 'goodieId',
        });

        expect(goodieServiceMock.getValidGoodie).toHaveBeenCalledWith(
          'goodieId',
          'memberPlanId',
          PaymentPeriodicity.yearly
        );
        expect(memberContextMock.createSubscription).toHaveBeenCalledWith(
          expect.objectContaining({ goodieId: 'goodieId' })
        );
      });

      it('should apply discountCode discount for a monthly subscription', async () => {
        prismaMock.discountCode.findUnique.mockResolvedValue(validDiscountCode);

        await service.createSubscription('userId', {
          ...baseArgs,
          discountCode: 'testdiscountCode',
          paymentPeriodicity: PaymentPeriodicity.monthly,
          monthlyAmount: 100,
        });

        // monthly: 100 * 1 = 100, 20% of 100 = 20
        expect(memberContextMock.createSubscription).toHaveBeenCalledWith(
          expect.objectContaining({
            discount: 20,
            discountCodeId: 'discountCodeId',
          })
        );
      });

      it('should apply discountCode discount for a yearly subscription', async () => {
        prismaMock.discountCode.findUnique.mockResolvedValue({
          ...validDiscountCode,
          discountPercent: 10,
        });

        await service.createSubscription('userId', {
          ...baseArgs,
          discountCode: 'testdiscountCode',
          paymentPeriodicity: PaymentPeriodicity.yearly,
          monthlyAmount: 100,
        });

        // yearly: 100 * 12 = 1200, 10% of 1200 = 120
        expect(memberContextMock.createSubscription).toHaveBeenCalledWith(
          expect.objectContaining({
            discount: 120,
            discountCodeId: 'discountCodeId',
          })
        );
      });

      it('hands the free first invoice of a 100 % discount code to the payment service', async () => {
        prismaMock.discountCode.findUnique.mockResolvedValue({
          ...validDiscountCode,
          discountPercent: 100,
        });

        await service.createSubscription('userId', {
          ...baseArgs,
          discountCode: 'testdiscountCode',
        });

        expect(memberContextMock.createSubscription).toHaveBeenCalledWith(
          expect.objectContaining({
            discount: 100,
            discountCodeId: 'discountCodeId',
          })
        );
        expect(paymentsMock.createPaymentWithProvider).toHaveBeenCalledWith(
          expect.objectContaining({
            paymentMethodID: 'paymentMethodId',
            saveCustomer: true,
            userId: 'userId',
          })
        );
      });
    });

    describe('the first printed issue the reader chose («Abo-Start»)', () => {
      // today is 1.1.2025; #117 shipped on 13.12.2024, #116 on 15.11.2024
      const current = {
        id: 'issue-117',
        number: 117,
        issueDate: new Date('2024-12-13T00:00:00.000Z'),
      };
      const previous = {
        id: 'issue-116',
        number: 116,
        issueDate: new Date('2024-11-15T00:00:00.000Z'),
      };
      const stored = () => {
        const { firstPrintIssueId, firstPrintIssueAfter } =
          memberContextMock.createSubscription.mock.calls.at(-1)?.[0] ?? {};

        return { firstPrintIssueId, firstPrintIssueAfter };
      };
      const nothing = { firstPrintIssueId: null, firstPrintIssueAfter: false };
      const chose = (currentIssueId: string, choice = 'current') =>
        service.createSubscription('userId', {
          ...baseArgs,
          firstPrintIssue: { currentIssueId, choice },
        } as any);

      beforeEach(() => {
        prismaMock.printIssue.findMany.mockReset();
        prismaMock.printIssue.findMany.mockResolvedValue([current, previous]);
        prismaMock.printIssue.findFirst.mockReset();
        prismaMock.printIssue.findFirst.mockResolvedValue(null);
      });

      it('starts with the shipped issue itself', async () => {
        await chose('issue-117');

        expect(prismaMock.printIssue.findMany).toHaveBeenCalledWith({
          where: { issueDate: { lte: new Date('2025-01-01T00:00:00.000Z') } },
          orderBy: [{ issueDate: 'desc' }, { number: 'desc' }],
          select: { id: true, number: true, issueDate: true },
          take: 2,
        });
        expect(stored()).toEqual({
          firstPrintIssueId: 'issue-117',
          firstPrintIssueAfter: false,
        });
      });

      it('starts with the upcoming issue itself once staff created it', async () => {
        prismaMock.printIssue.findFirst.mockResolvedValue({ id: 'issue-118' });

        await service.createSubscriptionWithConfirmation('userId', {
          ...baseArgs,
          firstPrintIssue: { currentIssueId: 'issue-117', choice: 'upcoming' },
        });

        // the next one in ship order
        expect(prismaMock.printIssue.findFirst).toHaveBeenCalledWith({
          where: {
            OR: [
              { issueDate: { gt: current.issueDate } },
              { issueDate: current.issueDate, number: { gt: 117 } },
            ],
          },
          orderBy: [{ issueDate: 'asc' }, { number: 'asc' }],
          select: { id: true },
        });
        expect(stored()).toEqual({
          firstPrintIssueId: 'issue-118',
          firstPrintIssueAfter: false,
        });
      });

      it('starts after the shipped issue while the upcoming one does not exist', async () => {
        await chose('issue-117', 'upcoming');

        expect(stored()).toEqual({
          firstPrintIssueId: 'issue-117',
          firstPrintIssueAfter: true,
        });
      });

      // The page was loaded before the newest issue shipped.
      it('still takes the issue before the current one', async () => {
        await chose('issue-116');

        expect(stored()).toEqual({
          firstPrintIssueId: 'issue-116',
          firstPrintIssueAfter: false,
        });
      });

      // An older id would reach back into supplements of issues long out.
      it('stores no choice for an older issue, an unknown one, one not shipped yet, or none at all', async () => {
        await chose('issue-110');
        expect(stored()).toEqual(nothing);

        await chose('nope');
        expect(stored()).toEqual(nothing);

        // not shipped by today, so not among the latest shipped ones
        await chose('issue-118');
        expect(stored()).toEqual(nothing);

        await service.createSubscription('userId', baseArgs);
        expect(stored()).toEqual(nothing);
      });
    });

    describe('unhappy path', () => {
      it('should throw if the payment method belongs to a deleted provider', async () => {
        prismaMock.paymentMethod.findFirst.mockResolvedValue({
          id: 'paymentMethodId',
          paymentProviderID: 'mollie',
        });
        prismaMock.settingPaymentProvider.findMany.mockResolvedValue([
          { id: 'mollie' },
        ]);

        await expect(
          service.createSubscription('userId', baseArgs)
        ).rejects.toThrow('is no longer offered');
        expect(memberContextMock.createSubscription).not.toHaveBeenCalled();
      });

      it('should throw if discountCode is not found', async () => {
        prismaMock.discountCode.findUnique.mockResolvedValue(null);

        await expect(
          service.createSubscription('userId', {
            ...baseArgs,
            discountCode: 'invalid',
          })
        ).rejects.toMatchSnapshot();
      });

      it('should throw if discountCode is not yet valid', async () => {
        prismaMock.discountCode.findUnique.mockResolvedValue({
          ...validDiscountCode,
          validFrom: new Date('2025-06-01'),
        });

        await expect(
          service.createSubscription('userId', {
            ...baseArgs,
            discountCode: 'testdiscountCode',
          })
        ).rejects.toMatchSnapshot();
      });

      it('should throw if discountCode has expired', async () => {
        prismaMock.discountCode.findUnique.mockResolvedValue({
          ...validDiscountCode,
          validTo: new Date('2024-12-31'),
        });

        await expect(
          service.createSubscription('userId', {
            ...baseArgs,
            discountCode: 'testdiscountCode',
          })
        ).rejects.toMatchSnapshot();
      });
    });
  });

  describe('updateSubscription', () => {
    const paymentMethods: Record<string, object> = {
      currentPm: { id: 'currentPm', paymentProviderID: 'mollie' },
      otherPm: { id: 'otherPm', paymentProviderID: 'mollie' },
    };

    const input = {
      memberPlanID: 'memberPlanId',
      paymentPeriodicity: PaymentPeriodicity.monthly,
      monthlyAmount: 100,
      autoRenew: true,
      userID: 'userId',
    };

    beforeEach(() => {
      prismaMock.subscription.findUnique.mockResolvedValue({
        id: 'subscriptionId',
        userID: 'userId',
        paymentMethodID: 'currentPm',
        paymentPeriodicity: PaymentPeriodicity.monthly,
        extendable: true,
        deactivation: null,
      });
      prismaMock.subscription.update.mockResolvedValue({
        id: 'subscriptionId',
      });
      prismaMock.paymentMethod.findUnique.mockImplementation(
        async ({ where }: { where: { id: string } }) =>
          paymentMethods[where.id] ?? null
      );
      prismaMock.settingPaymentProvider.findMany.mockResolvedValue([
        { id: 'mollie' },
      ]);
    });

    it('refuses to switch to a payment method of a deleted provider', async () => {
      await expect(
        service.updateSubscription('subscriptionId', {
          ...input,
          paymentMethodID: 'otherPm',
        })
      ).rejects.toThrow('is no longer offered');
      expect(prismaMock.subscription.update).not.toHaveBeenCalled();
    });

    it('still updates a subscription that keeps its payment method', async () => {
      await service.updateSubscription('subscriptionId', {
        ...input,
        paymentMethodID: 'currentPm',
      });

      expect(prismaMock.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ paymentMethodID: 'currentPm' }),
        })
      );
    });

    it('refuses to update a subscription of another user', async () => {
      const foreignSubscription = {
        id: 'foreignSubscriptionId',
        userID: 'otherUserId',
        paymentMethodID: 'currentPm',
        paymentPeriodicity: PaymentPeriodicity.monthly,
        extendable: true,
        deactivation: null,
      };
      // only a lookup that is not scoped to the requesting user finds it
      prismaMock.subscription.findUnique.mockImplementation(
        async ({ where }: { where: { userID?: string } }) =>
          where.userID === undefined || where.userID === 'otherUserId' ?
            foreignSubscription
          : null
      );

      await expect(
        service.updateSubscription('foreignSubscriptionId', {
          ...input,
          paymentMethodID: 'currentPm',
        })
      ).rejects.toThrow();
      expect(prismaMock.subscription.update).not.toHaveBeenCalled();
    });

    it('does not update when the payment configuration is invalid', async () => {
      memberContextMock.validateSubscriptionPaymentConfiguration.mockRejectedValue(
        new Error('payment configuration invalid')
      );

      await expect(
        service.updateSubscription('subscriptionId', {
          ...input,
          paymentMethodID: 'currentPm',
        })
      ).rejects.toThrow('payment configuration invalid');
      expect(prismaMock.subscription.update).not.toHaveBeenCalled();
    });
  });

  describe('extendSubscription', () => {
    const paymentMethods: Record<string, object> = {
      currentPm: { id: 'currentPm', paymentProviderID: 'mollie' },
    };

    const subscription = {
      id: 'subscriptionId',
      userID: 'userId',
      memberPlanID: 'memberPlanId',
      paymentMethodID: 'currentPm',
      paymentPeriodicity: PaymentPeriodicity.yearly,
      autoRenew: true,
      extendable: true,
      memberPlan: { id: 'memberPlanId', migrateToTargetPaymentMethodID: null },
    };

    beforeEach(() => {
      prismaMock.subscription.findUnique.mockResolvedValue({ ...subscription });
      prismaMock.subscription.update.mockImplementation(
        async ({ data }: { data: object }) => ({ ...subscription, ...data })
      );
      prismaMock.paymentMethod.findUnique.mockImplementation(
        async ({ where }: { where: { id: string } }) =>
          paymentMethods[where.id] ?? null
      );
      prismaMock.invoice.findMany.mockResolvedValue([]);
      // no retired payment providers
      prismaMock.settingPaymentProvider.findMany.mockResolvedValue([]);
      memberContextMock.renewSubscriptionForUser.mockResolvedValue({
        id: 'invoiceId',
      });
      // not off-session, so the payment is created with the provider
      paymentsMock.getProviders.mockReturnValue([
        { id: 'mollie', isOffSession: async () => false },
      ]);
    });

    it("renews with the subscription's payment method", async () => {
      await service.extendSubscription('userId', {
        subscriptionId: 'subscriptionId',
      });

      expect(prismaMock.subscription.update).not.toHaveBeenCalled();
      expect(paymentsMock.createPaymentWithProvider).toHaveBeenCalledWith(
        expect.objectContaining({ paymentMethodID: 'currentPm' })
      );
    });
  });

  describe('reactivateUserSubscription', () => {
    it('reactivates a subscription of the requesting user', async () => {
      const deactivated = {
        id: 'subscriptionId',
        userID: 'userId',
        deactivation: { id: 'deactivationId' },
      };
      prismaMock.subscription.findUnique.mockResolvedValue(deactivated);
      subscriptionServiceMock.reactivateSubscription.mockResolvedValue({
        ...deactivated,
        deactivation: null,
      });

      const result = await service.reactivateUserSubscription(
        'userId',
        'subscriptionId'
      );

      // the lookup has to be scoped to the user, otherwise anybody could
      // reactivate a foreign subscription
      expect(prismaMock.subscription.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'subscriptionId',
            userID: 'userId',
          }),
        })
      );
      expect(
        subscriptionServiceMock.reactivateSubscription
      ).toHaveBeenCalledWith('subscriptionId');
      expect(result).toMatchObject({ deactivation: null });
    });

    it('throws when the subscription does not belong to the user', async () => {
      prismaMock.subscription.findUnique.mockResolvedValue(null);

      await expect(
        service.reactivateUserSubscription('userId', 'foreignSubscriptionId')
      ).rejects.toThrow();
      expect(
        subscriptionServiceMock.reactivateSubscription
      ).not.toHaveBeenCalled();
    });

    it('throws when the subscription is not deactivated', async () => {
      prismaMock.subscription.findUnique.mockResolvedValue({
        id: 'subscriptionId',
        userID: 'userId',
        deactivation: null,
      });

      await expect(
        service.reactivateUserSubscription('userId', 'subscriptionId')
      ).rejects.toThrow();
      expect(
        subscriptionServiceMock.reactivateSubscription
      ).not.toHaveBeenCalled();
    });
  });
});
