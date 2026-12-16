import { Currency, PaymentPeriodicity } from '@prisma/client';
import { setLogger } from '@wepublish/utils/api';
import { WEBHOOK_SENDER_PROPERTY } from '@wepublish/webhook/api';
import pino from 'pino';
import { UpgradeSubscriptionService } from './upgrade-subscription.service';

const settle = () => new Promise(resolve => setImmediate(resolve));

const replaced = {
  id: 'deactivation-1',
  date: new Date('2026-12-08T10:00:00.000Z'),
  reason: 'userReplacedSubscription',
};

/** What the webhooks read: the old subscription, before and after the call. */
const reads = (before: typeof replaced | null, after: typeof replaced | null) => {
  const state = (deactivation: typeof replaced | null) => ({
    id: 'old-subscription',
    userID: 'user-1',
    memberPlanID: 'plan-1',
    deactivation,
    replacedBy: [{ id: 'new-subscription' }],
  });

  return {
    subscription: {
      findUnique: vi
        .fn()
        .mockResolvedValueOnce(state(before))
        .mockResolvedValue(state(after)),
    },
  };
};

const build = (prisma: object, memberContext: object = {}) => {
  const service = new UpgradeSubscriptionService(
    prisma as never,
    memberContext as never,
    {} as never,
    { createPaymentWithProvider: vi.fn(async () => ({ id: 'payment-1' })) } as never,
    {} as never,
    { settingByName: vi.fn(async () => ({ value: false })) } as never
  );
  const dispatch = vi.fn().mockResolvedValue(undefined);
  const withWebhooks = (hookPrisma: object) =>
    Object.assign(service, {
      [WEBHOOK_SENDER_PROPERTY]: { dispatch, prisma: hookPrisma },
    });

  return { service, dispatch, withWebhooks };
};

describe('UpgradeSubscriptionService webhooks', () => {
  beforeAll(() => setLogger(pino({ level: 'silent' })));
  afterAll(() => setLogger(undefined));

  it('reports the upgraded subscription as cancelled, replaced by the new one', async () => {
    const memberContext = {
      createSubscription: vi.fn(async () => ({
        subscription: { id: 'new-subscription' },
        invoice: { id: 'invoice-1' },
      })),
      cancelInvoicesForSubscription: vi.fn(),
      cancelRemoteSubscription: vi.fn(),
    };
    const { service, dispatch, withWebhooks } = build(
      {
        subscription: {
          findUnique: vi.fn(async () => ({
            id: 'old-subscription',
            userID: 'user-1',
            memberPlanID: 'plan-1',
            currency: Currency.CHF,
            paymentPeriodicity: PaymentPeriodicity.yearly,
            extendable: true,
            periods: [
              {
                id: 'period-1',
                amount: 100,
                startsAt: new Date('2026-01-01'),
                endsAt: new Date('2999-01-01'),
                invoice: { paidAt: new Date('2026-01-01') },
              },
            ],
          })),
          update: vi.fn(),
        },
        memberPlan: {
          findUnique: vi.fn(async () => ({
            id: 'plan-2',
            currency: Currency.CHF,
            availablePaymentMethods: [
              {
                paymentMethodIDs: ['method-1'],
                paymentPeriodicities: [PaymentPeriodicity.yearly],
              },
            ],
          })),
        },
        paymentMethod: { findUnique: vi.fn(async () => null) },
      },
      memberContext
    );
    withWebhooks(reads(null, replaced));

    await service.upgradeSubscription({
      userId: 'user-1',
      subscriptionId: 'old-subscription',
      memberPlanId: 'plan-2',
      paymentMethodId: 'method-1',
      monthlyAmount: 20,
    });
    await settle();

    expect(memberContext.createSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ origin: 'upgrade' })
    );
    expect(dispatch).toHaveBeenCalledExactlyOnceWith(
      'subscription.cancelled',
      expect.objectContaining({
        subscriptionId: 'old-subscription',
        reason: 'userReplacedSubscription',
        replacedBySubscriptionId: 'new-subscription',
      }),
      {
        dedupeKey:
          'subscription.cancelled:deactivation-1:userReplacedSubscription',
      }
    );
  });

  describe('reverting an upgrade', () => {
    const revert = async (deactivation: typeof replaced | null) => {
      const { service, dispatch, withWebhooks } = build({
        subscription: {
          findUnique: vi.fn(async () => ({
            id: 'old-subscription',
            userID: 'user-1',
            paidUntil: new Date('2027-01-01'),
            deactivation,
            periods: [],
          })),
          findMany: vi.fn(async () => [
            { id: 'new-subscription', invoices: [{ id: 'invoice-1' }] },
          ]),
          delete: vi.fn(),
          update: vi.fn(async () => ({ id: 'old-subscription' })),
        },
        invoice: {
          findMany: vi.fn(async () => [{ id: 'invoice-1' }]),
          deleteMany: vi.fn(),
        },
        payment: { deleteMany: vi.fn() },
        subscriptionPeriod: { deleteMany: vi.fn(), update: vi.fn() },
        invoiceItem: { deleteMany: vi.fn() },
        subscriptionDeactivation: { delete: vi.fn() },
      });
      withWebhooks(reads(deactivation, null));

      await service.revertUpgrade({
        subscriptionId: 'old-subscription',
        userId: null,
      });
      await settle();

      return dispatch;
    };

    it('reports the original subscription as reactivated once its cancellation is gone', async () => {
      expect(await revert(replaced)).toHaveBeenCalledExactlyOnceWith(
        'subscription.reactivated',
        expect.objectContaining({
          subscriptionId: 'old-subscription',
          reason: 'upgrade-reverted',
        }),
        { dedupeKey: 'subscription.reactivated:deactivation-1' }
      );
    });

    it('reports no reactivation when the original had no cancellation on record', async () => {
      expect(await revert(null)).not.toHaveBeenCalled();
    });
  });
});
