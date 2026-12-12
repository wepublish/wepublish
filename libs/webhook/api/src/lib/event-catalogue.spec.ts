import { AllPermissions } from '@wepublish/permissions';
import {
  isWebhookEventType,
  parseWebhookEventData,
  WEBHOOK_EVENTS,
  WEBHOOK_EVENT_TYPES,
} from './event-catalogue';

describe('webhook event catalogue', () => {
  it('knows user.created', () => {
    expect(WEBHOOK_EVENT_TYPES).toContain('user.created');
    expect(isWebhookEventType('user.created')).toBe(true);
    expect(isWebhookEventType('user.exploded')).toBe(false);
  });

  it.each(WEBHOOK_EVENT_TYPES)(
    '%s has a description, a known read permission and an example that fits its schema',
    type => {
      const definition = WEBHOOK_EVENTS[type];

      expect(definition.description).not.toBe('');
      expect(AllPermissions).toContain(definition.permission);
      expect(parseWebhookEventData(type, definition.example)).toEqual(
        definition.example
      );
    }
  );

  it('refuses data that does not fit the schema', () => {
    expect(() =>
      parseWebhookEventData('user.created', { userId: 'u1', origin: 'import' })
    ).toThrow();
  });

  // Thin payloads: a field nobody declared must not slip out to a receiver.
  it('refuses fields the schema does not declare', () => {
    expect(() =>
      parseWebhookEventData('user.created', {
        ...WEBHOOK_EVENTS['user.created'].example,
        email: 'reader@example.com',
      })
    ).toThrow();
  });

  it.each([
    'article.published',
    'article.unpublished',
    'page.published',
    'page.unpublished',
  ])('knows %s', type => {
    expect(WEBHOOK_EVENT_TYPES).toContain(type);
  });

  // Nothing is read later: every event goes out as it was reported.
  it.each(WEBHOOK_EVENT_TYPES)('%s has no second shape to be stored in', type => {
    expect(WEBHOOK_EVENTS[type]).not.toHaveProperty('reference');
  });

  it.each(['article.unpublished', 'page.unpublished'] as const)(
    '%s says whether the content was unpublished or deleted',
    type => {
      const { example } = WEBHOOK_EVENTS[type];

      expect(
        parseWebhookEventData(type, { ...example, reason: 'deleted' })
      ).toMatchObject({ reason: 'deleted' });
      expect(() =>
        parseWebhookEventData(type, { ...example, reason: 'expired' })
      ).toThrow();
    }
  );

  describe('subscription and invoice events', () => {
    const moneyEvents = [
      'subscription.created',
      'subscription.activated',
      'subscription.renewed',
      'subscription.cancelled',
      'subscription.reactivated',
      'invoice.paid',
    ] as const;

    it.each(moneyEvents)('knows %s', type => {
      expect(WEBHOOK_EVENT_TYPES).toContain(type);
    });

    // The sender adds name and email for `data.userId` for endpoints that
    // asked for personal data.
    it.each(moneyEvents)('%s names the user it is about', type => {
      expect(WEBHOOK_EVENTS[type].example.userId).toEqual(expect.any(String));
    });

    it('subscription.created says where the subscription came from', () => {
      const { example } = WEBHOOK_EVENTS['subscription.created'];

      for (const origin of [
        'checkout',
        'checkout-confirmation',
        'staff',
        'upgrade',
        'gift',
      ]) {
        expect(
          parseWebhookEventData('subscription.created', { ...example, origin })
        ).toMatchObject({ origin });
      }

      expect(() =>
        parseWebhookEventData('subscription.created', {
          ...example,
          origin: 'import',
        })
      ).toThrow();
    });

    it('subscription.cancelled tells an expiry from a cancellation by the user', () => {
      const { example } = WEBHOOK_EVENTS['subscription.cancelled'];

      for (const reason of [
        'none',
        'userSelfDeactivated',
        'invoiceNotPaid',
        'userReplacedSubscription',
        'chargeback',
        'expired',
      ]) {
        expect(
          parseWebhookEventData('subscription.cancelled', { ...example, reason })
        ).toMatchObject({ reason });
      }
    });

    it('subscription.cancelled carries the day it takes effect and the replacement', () => {
      expect(
        parseWebhookEventData('subscription.cancelled', {
          ...WEBHOOK_EVENTS['subscription.cancelled'].example,
          effectiveDate: '2027-03-01T00:00:00.000Z',
          replacedBySubscriptionId: 'subscription-2',
        })
      ).toMatchObject({
        effectiveDate: '2027-03-01T00:00:00.000Z',
        replacedBySubscriptionId: 'subscription-2',
      });
    });

    it('subscription.reactivated says what lifted the cancellation', () => {
      const { example } = WEBHOOK_EVENTS['subscription.reactivated'];

      for (const reason of ['staff', 'user', 'payment', 'upgrade-reverted']) {
        expect(
          parseWebhookEventData('subscription.reactivated', {
            ...example,
            reason,
          })
        ).toMatchObject({ reason });
      }
    });

    it('invoice.paid also covers invoices without a subscription or a known buyer', () => {
      expect(
        parseWebhookEventData('invoice.paid', {
          ...WEBHOOK_EVENTS['invoice.paid'].example,
          subscriptionId: null,
          userId: null,
        })
      ).toMatchObject({ subscriptionId: null, userId: null });
    });

    it.each(moneyEvents)('%s carries no amount, address or payment detail', type => {
      expect(Object.keys(WEBHOOK_EVENTS[type].example).join(' ')).not.toMatch(
        /amount|mail|address|token|card|iban/i
      );
    });
  });

  describe('gift code events', () => {
    const giftEvents = ['gift_code.purchased', 'gift_code.redeemed'] as const;

    it.each(giftEvents)('knows %s', type => {
      expect(WEBHOOK_EVENT_TYPES).toContain(type);
    });

    // The code itself redeems a subscription: whoever reads it can use it.
    it.each(giftEvents)('%s never carries the code', type => {
      expect(Object.keys(WEBHOOK_EVENTS[type].example)).not.toContain('code');
      expect(() =>
        parseWebhookEventData(type, {
          ...WEBHOOK_EVENTS[type].example,
          code: 'ABCDEFGHJKMN',
        })
      ).toThrow();
    });

    it('gift_code.purchased also covers a buyer whose account is gone', async () => {
      expect(
        parseWebhookEventData('gift_code.purchased', {
          ...WEBHOOK_EVENTS['gift_code.purchased'].example,
          userId: null,
        })
      ).toMatchObject({ userId: null });
    });

    it('gift_code.redeemed says what the code did', () => {
      const { example } = WEBHOOK_EVENTS['gift_code.redeemed'];

      for (const action of [
        'createdSubscription',
        'extendedSubscription',
        'paidInvoice',
      ]) {
        expect(
          parseWebhookEventData('gift_code.redeemed', { ...example, action })
        ).toMatchObject({ action });
      }
    });
  });
});
