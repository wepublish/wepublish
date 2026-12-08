import type { Mock } from 'vitest';
import { setLogger } from '@wepublish/utils/api';
import {
  parseWebhookEventData,
  WEBHOOK_SENDER_PROPERTY,
  WebhookContext,
  WebhookEventType,
} from '@wepublish/webhook/api';
import pino from 'pino';
import { InvoicePaidWebhooks } from './invoice-webhook-events';

const PAID_AT = new Date('2026-12-08T10:00:00.000Z');
const PAID_UNTIL = new Date('2027-12-08T10:00:00.000Z');

class Invoices {
  @InvoicePaidWebhooks(({ args: [id] }: WebhookContext<[string]>) => id)
  async markAsPaid(_id: string) {
    return undefined;
  }

  @InvoicePaidWebhooks(({ args: [id] }: WebhookContext<[string]>) => id)
  async fail(_id: string) {
    throw new Error('the database is gone');
  }
}

const settle = () => new Promise(resolve => setImmediate(resolve));

describe('@InvoicePaidWebhooks', () => {
  beforeAll(() => setLogger(pino({ level: 'silent' })));
  afterAll(() => setLogger(undefined));

  let invoices: Invoices;
  let dispatch: Mock;
  let invoice: Record<string, unknown> | null;
  let earlierPeriods: number;

  const sent = (type: WebhookEventType) =>
    dispatch.mock.calls.filter(([sentType]) => sentType === type);
  const types = () => dispatch.mock.calls.map(([type]) => type).sort();

  beforeEach(() => {
    invoice = {
      id: 'invoice-1',
      paidAt: PAID_AT,
      canceledAt: null,
      userID: 'user-1',
      subscription: {
        id: 'subscription-1',
        userID: 'user-1',
        memberPlanID: 'plan-1',
        paidUntil: PAID_UNTIL,
        importedAt: null,
      },
      subscriptionPeriods: [{ startsAt: new Date('2026-12-08T00:00:00.000Z') }],
    };
    earlierPeriods = 0;
    dispatch = vi.fn().mockResolvedValue(undefined);

    invoices = new Invoices();
    Object.assign(invoices, {
      [WEBHOOK_SENDER_PROPERTY]: {
        dispatch,
        prisma: {
          invoice: {
            findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
              where.id === 'invoice-1' ? invoice : null
            ),
          },
          subscriptionPeriod: { count: vi.fn(async () => earlierPeriods) },
        },
      },
    });
  });

  it('reports invoice.paid once per invoice', async () => {
    await invoices.markAsPaid('invoice-1');
    await settle();

    const [[, data, options]] = sent('invoice.paid');

    expect(parseWebhookEventData('invoice.paid', data)).toEqual({
      invoiceId: 'invoice-1',
      subscriptionId: 'subscription-1',
      userId: 'user-1',
      paidAt: PAID_AT.toISOString(),
    });
    expect(options).toEqual({ dedupeKey: 'invoice.paid:invoice-1' });
  });

  it('reports nothing for an invoice that is not paid, is cancelled or does not exist', async () => {
    invoice = { ...invoice, paidAt: null };
    await invoices.markAsPaid('invoice-1');

    invoice = { ...invoice, paidAt: PAID_AT, canceledAt: PAID_AT };
    await invoices.markAsPaid('invoice-1');

    await invoices.markAsPaid('invoice-9');
    await settle();

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('reports nothing when the method fails', async () => {
    await expect(invoices.fail('invoice-1')).rejects.toThrow(
      'the database is gone'
    );
    await settle();

    expect(dispatch).not.toHaveBeenCalled();
  });

  describe('the first period of a subscription', () => {
    it('reports subscription.activated once per subscription', async () => {
      await invoices.markAsPaid('invoice-1');
      await settle();

      const [[, data, options]] = sent('subscription.activated');

      expect(parseWebhookEventData('subscription.activated', data)).toEqual({
        subscriptionId: 'subscription-1',
        userId: 'user-1',
        memberPlanId: 'plan-1',
        invoiceId: 'invoice-1',
        paidUntil: PAID_UNTIL.toISOString(),
        activatedAt: PAID_AT.toISOString(),
      });
      expect(options).toEqual({
        dedupeKey: 'subscription.activated:subscription-1',
      });
      expect(types()).toEqual(['invoice.paid', 'subscription.activated']);
    });

    // It was active before it came here, so its first payment here renews it.
    it('is a renewal for an imported subscription', async () => {
      invoice = {
        ...invoice,
        subscription: {
          ...(invoice?.['subscription'] as object),
          importedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      };

      await invoices.markAsPaid('invoice-1');
      await settle();

      expect(types()).toEqual(['invoice.paid', 'subscription.renewed']);
    });
  });

  describe('a later period', () => {
    it('reports subscription.renewed once per invoice', async () => {
      earlierPeriods = 2;

      await invoices.markAsPaid('invoice-1');
      await settle();

      const [[, data, options]] = sent('subscription.renewed');

      expect(parseWebhookEventData('subscription.renewed', data)).toEqual({
        subscriptionId: 'subscription-1',
        userId: 'user-1',
        memberPlanId: 'plan-1',
        invoiceId: 'invoice-1',
        paidUntil: PAID_UNTIL.toISOString(),
        renewedAt: PAID_AT.toISOString(),
      });
      expect(options).toEqual({
        dedupeKey: 'subscription.renewed:invoice-1',
      });
      expect(types()).toEqual(['invoice.paid', 'subscription.renewed']);
    });
  });

  it('reports invoice.paid for the buyer and no subscription event for an invoice without a subscription', async () => {
    invoice = { ...invoice, subscription: null, subscriptionPeriods: [] };

    await invoices.markAsPaid('invoice-1');
    await settle();

    expect(types()).toEqual(['invoice.paid']);
    expect(sent('invoice.paid')[0][1]).toMatchObject({
      subscriptionId: null,
      userId: 'user-1',
    });
  });

  it('reports only invoice.paid when the invoice has no period', async () => {
    invoice = { ...invoice, subscriptionPeriods: [] };

    await invoices.markAsPaid('invoice-1');
    await settle();

    expect(types()).toEqual(['invoice.paid']);
  });
});
