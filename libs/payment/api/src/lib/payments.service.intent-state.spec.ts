import type { Mock } from 'vitest';
import { PaymentState } from '@prisma/client';
import { setLogger } from '@wepublish/utils/api';
import { WEBHOOK_SENDER_PROPERTY } from '@wepublish/webhook/api';
import pino from 'pino';
import { PaymentProvider } from './payment-provider/payment-provider';
import { PaymentsService } from './payments.service';

const settle = () => new Promise(resolve => setImmediate(resolve));

const unpaid = {
  id: 'deactivation-1',
  date: new Date('2026-12-01T00:00:00.000Z'),
  reason: 'invoiceNotPaid',
};

describe('PaymentsService.applyIntentState', () => {
  beforeAll(() => setLogger(pino({ level: 'silent' })));
  afterAll(() => setLogger(undefined));

  let service: PaymentsService;
  let dispatch: Mock;
  let provider: { updatePaymentWithIntentState: Mock };
  let cancellation: typeof unpaid | null;
  let invoice: { subscriptionID: string | null };

  const apply = (state: PaymentState) =>
    service.applyIntentState(provider as unknown as PaymentProvider, {
      intentState: { paymentID: 'payment-1', state },
    });

  beforeEach(() => {
    cancellation = null;
    invoice = { subscriptionID: 'subscription-1' };
    dispatch = vi.fn().mockResolvedValue(undefined);
    provider = {
      updatePaymentWithIntentState: vi
        .fn()
        .mockResolvedValue({ id: 'payment-1', invoiceID: 'invoice-1' }),
    };

    service = new PaymentsService(
      {} as never,
      { paymentProviders: [] } as never,
      {} as never,
      {} as never,
      {} as never
    );
    Object.assign(service, {
      [WEBHOOK_SENDER_PROPERTY]: {
        dispatch,
        prisma: {
          payment: {
            findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
              where.id === 'payment-1' ? { invoiceID: 'invoice-1' } : null
            ),
          },
          invoice: {
            findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
              where.id === 'invoice-1' ? invoice : null
            ),
          },
          subscription: {
            findUnique: vi.fn(async () => ({
              id: 'subscription-1',
              userID: 'user-1',
              memberPlanID: 'plan-1',
              deactivation: cancellation,
              replacedBy: [],
            })),
          },
        },
      },
    });
  });

  it('hands the state to the provider and returns the payment', async () => {
    await expect(apply(PaymentState.paid)).resolves.toEqual({
      id: 'payment-1',
      invoiceID: 'invoice-1',
    });
    expect(
      provider.updatePaymentWithIntentState
    ).toHaveBeenCalledExactlyOnceWith({
      intentState: { paymentID: 'payment-1', state: PaymentState.paid },
    });
  });

  it('reports a reactivation when a late payment lifts an unpaid deactivation', async () => {
    cancellation = unpaid;
    provider.updatePaymentWithIntentState.mockImplementation(async () => {
      cancellation = null;
    });

    await apply(PaymentState.paid);
    await settle();

    expect(dispatch).toHaveBeenCalledExactlyOnceWith(
      'subscription.reactivated',
      expect.objectContaining({
        subscriptionId: 'subscription-1',
        reason: 'payment',
      }),
      { dedupeKey: 'subscription.reactivated:deactivation-1' }
    );
  });

  it('reports a cancellation after a chargeback deactivated the subscription', async () => {
    provider.updatePaymentWithIntentState.mockImplementation(async () => {
      cancellation = unpaid;
    });

    await apply(PaymentState.chargeback);
    await settle();

    expect(dispatch).toHaveBeenCalledExactlyOnceWith(
      'subscription.cancelled',
      expect.objectContaining({
        subscriptionId: 'subscription-1',
        reason: 'invoiceNotPaid',
      }),
      { dedupeKey: 'subscription.cancelled:deactivation-1:invoiceNotPaid' }
    );
  });

  it('reports nothing when the state leaves the cancellation as it was', async () => {
    cancellation = unpaid;

    await apply(PaymentState.processing);
    await settle();

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('reports nothing for an invoice without a subscription', async () => {
    invoice = { subscriptionID: null };

    await apply(PaymentState.paid);
    await settle();

    expect(dispatch).not.toHaveBeenCalled();
  });
});
