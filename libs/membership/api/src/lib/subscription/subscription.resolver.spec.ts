import { PrismaClient } from '@prisma/client';
import { CanCreateSubscription } from '@wepublish/permissions';
import { PERMISSIONS_METADATA_KEY } from '@wepublish/permissions/api';
import { PublicSubscriptionResolver } from './subscription.resolver';
import { SubscriptionService } from './subscription.service';

const makeResolver = (prisma: unknown) =>
  new PublicSubscriptionResolver(
    null as any,
    null as any,
    null as any,
    prisma as PrismaClient,
    null as any,
    null as any,
    null as any,
    null as any,
    null as any,
    null as any,
    null as any
  );

describe('PublicSubscriptionResolver', () => {
  describe('canRevertUpgrade', () => {
    it('allows reverting an upgrade that has not been paid', async () => {
      const prisma = {
        subscription: {
          findMany: vi.fn(async () => [{ id: 'replacement', invoices: [] }]),
        },
      };

      const canRevert = await makeResolver(prisma).canRevertUpgrade({
        id: 'subscription-id',
      } as any);

      expect(prisma.subscription.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            replacesSubscriptionID: 'subscription-id',
          }),
        })
      );
      expect(canRevert).toBe(true);
    });

    it('refuses once the replacement subscription has a paid invoice', async () => {
      const prisma = {
        subscription: {
          findMany: vi.fn(async () => [
            { id: 'replacement', invoices: [{ id: 'paid-invoice' }] },
          ]),
        },
      };

      const canRevert = await makeResolver(prisma).canRevertUpgrade({
        id: 'subscription-id',
      } as any);

      expect(canRevert).toBe(false);
    });

    it('refuses for a subscription that was never upgraded', async () => {
      const prisma = {
        subscription: { findMany: vi.fn(async () => []) },
      };

      const canRevert = await makeResolver(prisma).canRevertUpgrade({
        id: 'subscription-id',
      } as any);

      expect(canRevert).toBe(false);
    });
  });

  describe('updateSubscriptionPaymentMethod', () => {
    const args = {
      subscriptionId: 'sub-1',
      fromPaymentMethodId: 'payrexx',
      toPaymentMethodId: 'bexio',
    };

    it('moves the subscription with the service', async () => {
      const service = {
        updateSubscriptionPaymentMethod: vi.fn().mockResolvedValue(true),
      };
      const resolver = new PublicSubscriptionResolver(
        service as unknown as SubscriptionService,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any
      );

      await expect(
        resolver.updateSubscriptionPaymentMethod(args)
      ).resolves.toBe(true);
      expect(service.updateSubscriptionPaymentMethod).toHaveBeenCalledWith(
        args
      );
    });

    it('needs the permission to create subscriptions', () => {
      expect(
        Reflect.getMetadata(
          PERMISSIONS_METADATA_KEY,
          PublicSubscriptionResolver.prototype.updateSubscriptionPaymentMethod
        )
      ).toEqual([CanCreateSubscription]);
    });
  });

  describe('updateDeactivatedSubscriptionTerms', () => {
    const args = {
      subscriptionId: 'sub-1',
      autoRenew: true,
      extendable: true,
      monthlyAmount: 492,
    };

    it('sets the terms with the service', async () => {
      const service = {
        updateDeactivatedSubscriptionTerms: vi.fn().mockResolvedValue(true),
      };
      const resolver = new PublicSubscriptionResolver(
        service as unknown as SubscriptionService,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any
      );

      await expect(
        resolver.updateDeactivatedSubscriptionTerms(args)
      ).resolves.toBe(true);
      expect(service.updateDeactivatedSubscriptionTerms).toHaveBeenCalledWith(
        args
      );
    });

    it('needs the permission to create subscriptions', () => {
      expect(
        Reflect.getMetadata(
          PERMISSIONS_METADATA_KEY,
          PublicSubscriptionResolver.prototype
            .updateDeactivatedSubscriptionTerms
        )
      ).toEqual([CanCreateSubscription]);
    });
  });

  describe('canExtend', () => {
    const now = new Date('2026-10-20T12:00:00Z');
    const inDays = (days: number) =>
      new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

    beforeAll(() => {
      vi.useFakeTimers();
      vi.setSystemTime(now);
    });

    afterAll(() => {
      vi.useRealTimers();
    });

    const canExtend = (
      paidUntil: Date,
      windowSetting: { value: unknown } | null,
      pendingChange: unknown = null
    ) => {
      const prisma = { invoice: { findFirst: vi.fn(async () => null) } };
      const resolver = new PublicSubscriptionResolver(
        null as any,
        null as any,
        null as any,
        prisma as unknown as PrismaClient,
        { load: vi.fn(async () => ({ slug: 'bexio' })) } as any,
        { load: vi.fn(async () => null) } as any,
        null as any,
        null as any,
        { load: vi.fn(async () => windowSetting) } as any,
        { load: vi.fn(async () => pendingChange) } as any,
        null as any
      );

      return resolver.canExtend({
        id: 'subscription-id',
        userID: 'user-id',
        paymentMethodID: 'bexio',
        extendable: true,
        paidUntil,
      } as any);
    };

    it('offers extending within the configured window', async () => {
      expect(await canExtend(inDays(300), { value: 365 })).toBe(true);
    });

    it('does not offer extending before the configured window', async () => {
      expect(await canExtend(inDays(60), { value: 45 })).toBe(false);
    });

    it('falls back to 30 days when the setting is missing', async () => {
      expect(await canExtend(inDays(25), null)).toBe(true);
      expect(await canExtend(inDays(60), null)).toBe(false);
    });

    it('does not offer extending while the payment method is being changed', async () => {
      expect(
        await canExtend(inDays(25), null, {
          id: 'change-1',
          state: 'pending',
        })
      ).toBe(false);
    });
  });

  describe('legacy', () => {
    const importedAt = new Date('2026-11-01T08:00:00Z');

    it('is true for an imported subscription nobody paid for here yet', () => {
      expect(
        makeResolver({}).legacy({ importedAt, legacyEndedAt: null } as any)
      ).toBe(true);
    });

    it('is false once a payment was registered here', () => {
      expect(
        makeResolver({}).legacy({
          importedAt,
          legacyEndedAt: new Date('2026-11-19T10:00:00Z'),
        } as any)
      ).toBe(false);
    });

    it('is false for a subscription created here', () => {
      expect(
        makeResolver({}).legacy({
          importedAt: null,
          legacyEndedAt: null,
        } as any)
      ).toBe(false);
    });
  });

  describe('pendingPaymentMethodChange', () => {
    it('resolves the pending payment method change of the subscription', async () => {
      const change = { id: 'change-1', state: 'pending' };
      const load = vi.fn(async () => change);
      const resolver = new PublicSubscriptionResolver(
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        { load } as any,
        null as any
      );

      expect(
        await resolver.pendingPaymentMethodChange({
          id: 'subscription-id',
        } as any)
      ).toBe(change);
      expect(load).toHaveBeenCalledWith('subscription-id');
    });
  });

  describe('canRenewPaymentMethod', () => {
    it("asks whether the subscription's payment method can be renewed", async () => {
      const canRenew = vi.fn(async () => true);
      const resolver = new PublicSubscriptionResolver(
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        null as any,
        { canRenew } as any
      );

      expect(
        await resolver.canRenewPaymentMethod({
          paymentMethodID: 'pm-card',
        } as any)
      ).toBe(true);
      expect(canRenew).toHaveBeenCalledWith('pm-card');
    });
  });
});
