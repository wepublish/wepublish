import type { Mock } from 'vitest';
import { setLogger } from '@wepublish/utils/api';
import {
  parseWebhookEventData,
  WEBHOOK_SENDER_PROPERTY,
  WebhookContext,
} from '@wepublish/webhook/api';
import pino from 'pino';
import {
  SubscriptionCancelledWebhook,
  SubscriptionCreatedOrigin,
  SubscriptionCreatedWebhook,
  SubscriptionReactivatedWebhook,
} from './subscription-webhook-events';

const NOW = new Date('2026-12-08T10:00:00.000Z');
const PAID_UNTIL = new Date('2027-01-31T23:00:00.000Z');

type Cancellation = { id: string; date: Date; reason: string };

/** What the database holds about `subscription-1`; the methods change it. */
const stored = {
  exists: true,
  cancellation: null as Cancellation | null,
  replacedBy: [] as { id: string }[],
};

const cancellation = (reason: string, id = 'deactivation-1') => ({
  id,
  date: PAID_UNTIL,
  reason,
});

const created = {
  id: 'subscription-1',
  userID: 'user-1',
  memberPlanID: 'plan-1',
  startsAt: new Date('2026-12-01T00:00:00.000Z'),
  createdAt: new Date('2026-12-08T09:59:00.000Z'),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const byId = ({ args: [id] }: WebhookContext<[string, ...any[]]>) => id;

class Subscriptions {
  @SubscriptionCancelledWebhook(byId)
  async cancel(_id: string, reason: string, recordId?: string) {
    stored.cancellation = cancellation(reason, recordId);
  }

  @SubscriptionCancelledWebhook(byId, { reason: 'expired' })
  async expire(_id: string) {
    stored.cancellation = cancellation('userSelfDeactivated');
  }

  @SubscriptionCancelledWebhook(byId)
  async failToCancel(_id: string) {
    throw new Error('the provider refused');
  }

  @SubscriptionReactivatedWebhook(
    byId,
    ({ args: [, by] }: WebhookContext<[string, 'staff' | 'user']>) => by
  )
  async reactivate(_id: string, _by: 'staff' | 'user') {
    stored.cancellation = null;
  }

  // What a payment callback may do: either, or nothing at all.
  @SubscriptionReactivatedWebhook(byId, 'payment')
  @SubscriptionCancelledWebhook(byId)
  async applyPayment(_id: string, change: 'lift' | 'chargeback' | 'none') {
    if (change === 'lift') {
      stored.cancellation = null;
    }

    if (change === 'chargeback') {
      stored.cancellation = cancellation('invoiceNotPaid');
    }
  }

  @SubscriptionReactivatedWebhook(byId, 'upgrade-reverted')
  async remove(_id: string) {
    stored.exists = false;
  }

  @SubscriptionCreatedWebhook(
    ({
      args: [origin],
      result,
    }: WebhookContext<
      [SubscriptionCreatedOrigin | null, boolean?],
      typeof created | null
    >) => ({ subscription: result, origin })
  )
  async create(_origin: SubscriptionCreatedOrigin | null, fail = false) {
    return fail ? null : created;
  }
}

const settle = () => new Promise(resolve => setImmediate(resolve));

describe('subscription webhooks', () => {
  beforeAll(() => setLogger(pino({ level: 'silent' })));
  afterAll(() => setLogger(undefined));

  let subscriptions: Subscriptions;
  let dispatch: Mock;
  let findUnique: Mock;

  const sent = (type: string) =>
    dispatch.mock.calls.filter(([sentType]) => sentType === type);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);

    stored.exists = true;
    stored.cancellation = null;
    stored.replacedBy = [];

    dispatch = vi.fn().mockResolvedValue(undefined);
    findUnique = vi.fn(async ({ where }: { where: { id: string } }) =>
      stored.exists && where.id === 'subscription-1' ?
        {
          id: 'subscription-1',
          userID: 'user-1',
          memberPlanID: 'plan-1',
          deactivation: stored.cancellation && { ...stored.cancellation },
          replacedBy: stored.replacedBy,
        }
      : null
    );

    subscriptions = new Subscriptions();
    Object.assign(subscriptions, {
      [WEBHOOK_SENDER_PROPERTY]: {
        dispatch,
        prisma: { subscription: { findUnique } },
      },
    });
  });

  afterEach(() => vi.useRealTimers());

  describe('@SubscriptionCancelledWebhook', () => {
    it('reports a cancellation the method recorded, with its reason and the day it takes effect', async () => {
      await subscriptions.cancel('subscription-1', 'userSelfDeactivated');
      await settle();

      expect(dispatch).toHaveBeenCalledExactlyOnceWith(
        'subscription.cancelled',
        {
          subscriptionId: 'subscription-1',
          userId: 'user-1',
          memberPlanId: 'plan-1',
          reason: 'userSelfDeactivated',
          effectiveDate: PAID_UNTIL.toISOString(),
          replacedBySubscriptionId: null,
          cancelledAt: NOW.toISOString(),
        },
        {
          dedupeKey:
            'subscription.cancelled:deactivation-1:userSelfDeactivated',
        }
      );
      expect(() =>
        parseWebhookEventData(
          'subscription.cancelled',
          dispatch.mock.calls[0][1]
        )
      ).not.toThrow();
    });

    it('reports nothing when the cancellation was on record before', async () => {
      stored.cancellation = cancellation('userSelfDeactivated');

      await subscriptions.cancel('subscription-1', 'userSelfDeactivated');
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('reports again when the reason of the cancellation changes', async () => {
      stored.cancellation = cancellation('userSelfDeactivated');

      await subscriptions.cancel('subscription-1', 'invoiceNotPaid');
      await settle();

      expect(dispatch).toHaveBeenCalledExactlyOnceWith(
        'subscription.cancelled',
        expect.objectContaining({ reason: 'invoiceNotPaid' }),
        { dedupeKey: 'subscription.cancelled:deactivation-1:invoiceNotPaid' }
      );
    });

    it('reports a new cancellation that took the place of an old one', async () => {
      stored.cancellation = cancellation('userSelfDeactivated');

      await subscriptions.cancel(
        'subscription-1',
        'userSelfDeactivated',
        'deactivation-2'
      );
      await settle();

      expect(dispatch).toHaveBeenCalledExactlyOnceWith(
        'subscription.cancelled',
        expect.anything(),
        {
          dedupeKey:
            'subscription.cancelled:deactivation-2:userSelfDeactivated',
        }
      );
    });

    it('reports the reason the method knows better than the record', async () => {
      await subscriptions.expire('subscription-1');
      await settle();

      expect(dispatch).toHaveBeenCalledExactlyOnceWith(
        'subscription.cancelled',
        expect.objectContaining({ reason: 'expired' }),
        { dedupeKey: 'subscription.cancelled:deactivation-1:expired' }
      );
    });

    it('names the subscription that replaces the cancelled one', async () => {
      stored.replacedBy = [{ id: 'subscription-2' }];

      await subscriptions.cancel('subscription-1', 'userReplacedSubscription');
      await settle();

      expect(dispatch.mock.calls[0][1]).toMatchObject({
        reason: 'userReplacedSubscription',
        replacedBySubscriptionId: 'subscription-2',
      });
    });

    it('names no replacement for another reason', async () => {
      stored.replacedBy = [{ id: 'subscription-2' }];

      await subscriptions.cancel('subscription-1', 'userSelfDeactivated');
      await settle();

      expect(dispatch.mock.calls[0][1]).toMatchObject({
        replacedBySubscriptionId: null,
      });
    });

    it('reports nothing for a subscription it does not find', async () => {
      await subscriptions.cancel('subscription-9', 'userSelfDeactivated');
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('reports nothing when the method fails', async () => {
      await expect(
        subscriptions.failToCancel('subscription-1')
      ).rejects.toThrow('the provider refused');
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('lets the method run when the state cannot be read', async () => {
      findUnique.mockRejectedValue(new Error('connection lost'));

      await subscriptions.cancel('subscription-1', 'userSelfDeactivated');
      await settle();

      expect(stored.cancellation).not.toBeNull();
      expect(dispatch).not.toHaveBeenCalled();
    });
  });

  describe('@SubscriptionReactivatedWebhook', () => {
    it('reports that a cancellation was lifted, and by whom', async () => {
      stored.cancellation = cancellation('userSelfDeactivated');

      await subscriptions.reactivate('subscription-1', 'user');
      await settle();

      expect(dispatch).toHaveBeenCalledExactlyOnceWith(
        'subscription.reactivated',
        {
          subscriptionId: 'subscription-1',
          userId: 'user-1',
          memberPlanId: 'plan-1',
          reason: 'user',
          reactivatedAt: NOW.toISOString(),
        },
        { dedupeKey: 'subscription.reactivated:deactivation-1' }
      );
      expect(() =>
        parseWebhookEventData(
          'subscription.reactivated',
          dispatch.mock.calls[0][1]
        )
      ).not.toThrow();
    });

    it('reports nothing when there was no cancellation to lift', async () => {
      await subscriptions.reactivate('subscription-1', 'staff');
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('reports nothing when the subscription is gone afterwards', async () => {
      stored.cancellation = cancellation('userReplacedSubscription');

      await subscriptions.remove('subscription-1');
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });
  });

  describe('both on one method', () => {
    it('reports a reactivation when the method lifts a cancellation', async () => {
      stored.cancellation = cancellation('invoiceNotPaid');

      await subscriptions.applyPayment('subscription-1', 'lift');
      await settle();

      expect(sent('subscription.reactivated')).toHaveLength(1);
      expect(sent('subscription.reactivated')[0][1]).toMatchObject({
        reason: 'payment',
      });
      expect(sent('subscription.cancelled')).toHaveLength(0);
    });

    it('reports a cancellation when the method records one', async () => {
      await subscriptions.applyPayment('subscription-1', 'chargeback');
      await settle();

      expect(sent('subscription.cancelled')).toHaveLength(1);
      expect(sent('subscription.reactivated')).toHaveLength(0);
    });

    it('reports nothing when the method changes neither', async () => {
      stored.cancellation = cancellation('userSelfDeactivated');

      await subscriptions.applyPayment('subscription-1', 'none');
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });
  });

  describe('@SubscriptionCreatedWebhook', () => {
    it('reports a created subscription once, with where it came from', async () => {
      await subscriptions.create('checkout');
      await settle();

      expect(dispatch).toHaveBeenCalledExactlyOnceWith(
        'subscription.created',
        {
          subscriptionId: 'subscription-1',
          userId: 'user-1',
          memberPlanId: 'plan-1',
          origin: 'checkout',
          startsAt: '2026-12-01T00:00:00.000Z',
          createdAt: '2026-12-08T09:59:00.000Z',
        },
        { dedupeKey: 'subscription.created:subscription-1' }
      );
      expect(() =>
        parseWebhookEventData('subscription.created', dispatch.mock.calls[0][1])
      ).not.toThrow();
    });

    it('reports nothing without an origin: the caller reports it later', async () => {
      await subscriptions.create(null);
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('reports nothing without a subscription', async () => {
      await subscriptions.create('gift', true);
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });
  });
});
