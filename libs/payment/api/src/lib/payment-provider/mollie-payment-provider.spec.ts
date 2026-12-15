import {
  CheckIntentProps,
  CreatePaymentIntentProps,
  IntentState,
  PaymentProviderProps,
} from './payment-provider';
import type { NodeRequest } from '@nestjs/platform-node';
import {
  calculateAndFormatAmount,
  mapMollieEventToPaymentStatus,
  MolliePaymentProvider,
} from './mollie-payment-provider';
import bodyParser from 'body-parser';
import { PaymentState, SubscriptionDeactivationReason } from '@prisma/client';
import { PaymentMethod } from '@mollie/api-client';
import { PrismaClient } from '@prisma/client';
import {
  createNamespacedCacheTesting,
  type NamespacedCacheTesting,
} from '@wepublish/kv-ttl-cache/api/testing';
import { mapMolliePaymentMethods } from '../payment.methode.mapper';
import type { Mock } from 'vitest';
const mollieApiPaymentGet = {
  status: 'paid',
  price: 22,
  metadata: {
    paymentID: '22',
  },
  customerId: '23',
};
const mollieApiCustomerCreate = {
  id: 1,
};
const mollieApiPaymentCreate = {
  id: 1,
  getCheckoutUrl: vi.fn().mockReturnValue('https://mooked.mollie.com/url'),
  status: 'pending',
};
const mollieApiCustomerPaymentCreate = {
  id: 1,
  getCheckoutUrl: vi.fn().mockReturnValue('https://mooked.mollie.com/url'),
  status: 'pending',
};

const defaultCreatePaymentIntentProps: CreatePaymentIntentProps = {
  paymentID: '1',
  invoice: {
    createdAt: new Date(),
    description: 'Subscription',
    dueAt: new Date(),
    id: '22',
    mail: 'dev@wepublish.ch',
    modifiedAt: new Date(),
    items: [],
    paidAt: null,
    canceledAt: null,
    scheduledDeactivationAt: new Date(),
    manuallySetAsPaidByUserId: null,
    renewalSuccessMailSentAt: null,
    suppressRenewalSuccessMail: false,
    userID: null,
    sellableKind: null,
    currency: 'EUR',
    subscriptionID: '1',
  },
  currency: 'EUR',
  saveCustomer: true,
  successURL: 'http://success-url.wepublish.ch',
  failureURL: 'http://failure-url.wepublish.ch',
};

vi.mock('@mollie/api-client', async () => {
  const originalModule = await vi.importActual('@mollie/api-client');
  return {
    __esModule: true,
    ...originalModule,
    default: vi.fn(() => ({
      // Add any mock functions or properties needed here
      payments: {
        create: vi.fn().mockResolvedValue({
          ...mollieApiPaymentCreate,
          getCheckoutUrl: mollieApiPaymentCreate.getCheckoutUrl,
        }),
        get: vi.fn().mockResolvedValue(mollieApiPaymentGet),
      },
      customers: {
        create: vi.fn().mockResolvedValue(mollieApiCustomerCreate),
      },
      customerPayments: {
        create: vi.fn().mockResolvedValue({
          ...mollieApiCustomerPaymentCreate,
          getCheckoutUrl: mollieApiCustomerPaymentCreate.getCheckoutUrl,
        }),
      },
    })),
  };
});

const harnesses: NamespacedCacheTesting[] = [];

const cacheWith = async (
  config: object
): Promise<Pick<PaymentProviderProps, 'kv' | 'resets'>> => {
  const testing = await createNamespacedCacheTesting();
  harnesses.push(testing);
  await testing.cache.setNs('settings:paymentprovider', 'mollie', config, 60);

  return { kv: testing.cache, resets: testing.resets };
};

afterEach(async () => {
  await Promise.all(harnesses.splice(0).map(testing => testing.close()));
});

describe('MolliePaymentProvider', () => {
  let mollieOffSession: MolliePaymentProvider;
  let mollieOnSession: MolliePaymentProvider;

  beforeEach(async () => {
    const mockPrisma = {} as PrismaClient;
    const offSessionCache = await cacheWith({
      name: 'Mollie',
      offSessionPayments: true,
      webhookEndpointSecret: 'secret',
      mollie_apiBaseUrl: 'https://api.wepublish.works',
      apiKey: 'secret',
      mollie_methods: ['PAYPAL'],
    });

    const onSessionCache = await cacheWith({
      name: 'Mollie',
      offSessionPayments: false,
      webhookEndpointSecret: 'secret',
      mollie_apiBaseUrl: 'https://api.wepublish.works',
      apiKey: 'secret',
      mollie_methods: ['PAYPAL'],
    });

    mollieOffSession = new MolliePaymentProvider({
      id: 'mollie',
      incomingRequestHandler: bodyParser.urlencoded({ extended: true }),
      prisma: mockPrisma,
      ...offSessionCache,
    });

    mollieOnSession = new MolliePaymentProvider({
      id: 'mollie',
      incomingRequestHandler: bodyParser.urlencoded({ extended: true }),
      prisma: mockPrisma,
      ...onSessionCache,
    });
  });

  describe('webhookForPaymentIntent', () => {
    it('should reject unauthorized', async () => {
      const response = await mollieOffSession.webhookForPaymentIntent({
        req: {
          body: {},
        } as unknown as NodeRequest,
      });
      expect(response.status).toEqual(403);
    });

    it('should ignore missing id', async () => {
      const response = await mollieOffSession.webhookForPaymentIntent({
        req: {
          query: { key: 'secret' },
          body: {},
        } as unknown as NodeRequest,
      });
      expect(response.status).toEqual(200);
      expect(response.paymentStates).toEqual([]);
    });

    it('should process correct payload offsession mode', async () => {
      const transaction = { id: 'dd-1' };

      const response = await mollieOffSession.webhookForPaymentIntent({
        req: {
          query: { key: 'secret' },
          body: { id: transaction.id }, // Pass the transaction id as form data
        } as unknown as NodeRequest,
      });
      expect(response.status).toEqual(200);
      expect(response.paymentStates).toEqual([
        {
          customerID: '23',
          paymentData: JSON.stringify({
            status: 'paid',
            price: 22,
            metadata: { paymentID: '22' },
            customerId: '23',
          }),
          paymentID: '22',
          state: 'paid',
        } as IntentState,
      ]);
    });
    it('should process correct payload onsession mode', async () => {
      const transaction = { id: 'dd-1' };

      const response = await mollieOnSession.webhookForPaymentIntent({
        req: {
          query: { key: 'secret' },
          body: { id: transaction.id }, // Pass the transaction id as form data
        } as unknown as NodeRequest,
      });
      expect(response.status).toEqual(200);
      expect(response.paymentStates).toEqual([
        {
          customerID: undefined,
          paymentData: JSON.stringify({
            status: 'paid',
            price: 22,
            metadata: { paymentID: '22' },
            customerId: '23',
          }),
          paymentID: '22',
          state: 'paid',
        } as IntentState,
      ]);
    });
  });

  describe('mapMollieEventToPaymentStatus', () => {
    it('states should map correctly', async () => {
      const testStates = [
        {
          input: 'failed',
          result: PaymentState.requiresUserAction,
        },
        {
          input: 'expired',
          result: PaymentState.requiresUserAction,
        },
        {
          input: 'open',
          result: PaymentState.processing,
        },
        {
          input: 'authorized',
          result: PaymentState.processing,
        },
        {
          input: 'pending',
          result: PaymentState.processing,
        },
        {
          input: 'paid',
          result: PaymentState.paid,
        },
        {
          input: 'canceled',
          result: PaymentState.canceled,
        },
      ];

      for (const testState of testStates) {
        expect(mapMollieEventToPaymentStatus(testState.input)).toEqual(
          testState.result
        );
      }
    });
  });

  describe('calculateAndFormatAmount', () => {
    it('amount should be calculated and formated', async () => {
      const invoice = {
        items: [
          {
            amount: 20,
            quantity: 1,
          },
          {
            amount: 100,
            quantity: 1,
          },
        ],
      };
      expect(calculateAndFormatAmount(invoice)).toEqual('1.20');
      expect(
        calculateAndFormatAmount({ items: [{ amount: 20, quantity: 1 }] })
      ).toEqual('0.20');
      expect(
        calculateAndFormatAmount({ items: [{ amount: 9900, quantity: 1 }] })
      ).toEqual('99.00');
      expect(
        calculateAndFormatAmount({ items: [{ amount: 1, quantity: 1 }] })
      ).toEqual('0.01');
    });
  });

  describe('getPaymentMethode', () => {
    it('should parse payment methods', async () => {
      expect(mapMolliePaymentMethods(['PAYPAL', 'CREDITCARD'])).toEqual([
        PaymentMethod.paypal,
        PaymentMethod.creditcard,
      ]);
      expect(mapMolliePaymentMethods(['VOUCHER'])).toEqual([
        PaymentMethod.voucher,
      ]);
    });
  });

  describe('generateWebhookUrl', () => {
    it('should generate correct webhook url', async () => {
      expect(await mollieOffSession.generateWebhookUrl()).toEqual(
        'https://api.wepublish.works/payment-webhooks/mollie?key=secret'
      );
    });
  });

  describe('createIntent', () => {
    it('should return payment url onsession', async () => {
      expect(
        await mollieOnSession.createIntent(defaultCreatePaymentIntentProps)
      ).toEqual({
        intentData: '{"id":1,"status":"pending"}',
        intentID: 1,
        intentSecret: 'https://mooked.mollie.com/url',
        state: 'processing',
      });
    });
    it('should return payment url offsession first payment', async () => {
      expect(
        await mollieOffSession.createIntent(defaultCreatePaymentIntentProps)
      ).toEqual({
        intentData: '{"id":1,"status":"pending"}',
        intentID: 1,
        intentSecret: 'https://mooked.mollie.com/url',
        state: 'processing',
      });
    });
    it('should return payment url offsession secound payment', async () => {
      const modifiedCreatePaymentIntentProps = structuredClone(
        defaultCreatePaymentIntentProps
      );
      modifiedCreatePaymentIntentProps.customerID = '22';
      expect(
        await mollieOffSession.createIntent(modifiedCreatePaymentIntentProps)
      ).toEqual({
        intentData: '{"id":1,"status":"pending"}',
        intentID: 1,
        intentSecret: 'https://mooked.mollie.com/url',
        state: 'processing',
        awaitsConfirmation: true,
      });
    });
  });

  describe('createIntent for a stored customer', () => {
    it('keeps a recurring charge Mollie is still confirming instead of opening a checkout', async () => {
      const client = {
        customers: { create: vi.fn() },
        payments: { create: vi.fn() },
        customerPayments: {
          create: vi.fn().mockResolvedValue({
            id: 'tr_recurring',
            status: 'pending',
            getCheckoutUrl: () => null,
          }),
        },
      };
      vi.spyOn(mollieOffSession, 'getMollieGateway').mockResolvedValue(
        client as any
      );

      const intent = await mollieOffSession.createIntent({
        ...defaultCreatePaymentIntentProps,
        saveCustomer: false,
        customerID: 'cst_1',
      });

      expect(intent).toMatchObject({
        intentID: 'tr_recurring',
        state: PaymentState.processing,
        awaitsConfirmation: true,
      });
      expect(client.payments.create).not.toHaveBeenCalled();
      expect(client.customers.create).not.toHaveBeenCalled();
    });
  });

  describe('createIntent for a stored customer whose charge fails', () => {
    it('opens a checkout the reader has to complete', async () => {
      const client = {
        customers: { create: vi.fn().mockResolvedValue({ id: 'cst_new' }) },
        payments: {
          create: vi.fn().mockResolvedValue({
            id: 'tr_checkout',
            status: 'open',
            getCheckoutUrl: () => 'https://checkout',
          }),
        },
        customerPayments: {
          create: vi.fn().mockResolvedValue({
            id: 'tr_recurring',
            status: 'failed',
            getCheckoutUrl: () => null,
          }),
        },
      };
      vi.spyOn(mollieOffSession, 'getMollieGateway').mockResolvedValue(
        client as any
      );

      const intent = await mollieOffSession.createIntent({
        ...defaultCreatePaymentIntentProps,
        saveCustomer: false,
        customerID: 'cst_1',
      });

      expect(intent).toMatchObject({
        intentID: 'tr_checkout',
        intentSecret: 'https://checkout',
      });
      expect(intent.awaitsConfirmation).toBeFalsy();
    });
  });

  describe('createGatewayIntent', () => {
    it('should return payment url for offsession', async () => {
      expect(
        await mollieOffSession.createGatewayIntent(
          defaultCreatePaymentIntentProps
        )
      ).toEqual({
        intentData: '{"id":1,"status":"pending"}',
        intentID: 1,
        intentSecret: 'https://mooked.mollie.com/url',
        state: 'processing',
      });
    });
  });

  describe('createGatewayIntent without saving the customer', () => {
    const mockClient = () => ({
      customers: { create: vi.fn().mockResolvedValue({ id: 'cst_1' }) },
      payments: {
        create: vi.fn().mockResolvedValue({
          ...mollieApiPaymentCreate,
          getCheckoutUrl: mollieApiPaymentCreate.getCheckoutUrl,
        }),
      },
    });

    it('creates a one-off payment without a customer for a one-time purchase in off-session mode', async () => {
      const client = mockClient();
      vi.spyOn(mollieOffSession, 'getMollieGateway').mockResolvedValue(
        client as any
      );

      await mollieOffSession.createIntent({
        ...defaultCreatePaymentIntentProps,
        saveCustomer: false,
        customerID: undefined,
      });

      expect(client.customers.create).not.toHaveBeenCalled();
      expect(client.payments.create).toHaveBeenCalledWith(
        expect.objectContaining({
          customerId: undefined,
          sequenceType: 'oneoff',
        })
      );
    });

    it('still sets up a mandate when the customer is saved in off-session mode', async () => {
      const client = mockClient();
      vi.spyOn(mollieOffSession, 'getMollieGateway').mockResolvedValue(
        client as any
      );

      await mollieOffSession.createGatewayIntent(
        defaultCreatePaymentIntentProps
      );

      expect(client.customers.create).toHaveBeenCalled();
      expect(client.payments.create).toHaveBeenCalledWith(
        expect.objectContaining({
          customerId: 'cst_1',
          sequenceType: 'first',
        })
      );
    });

    it('still sets up a mandate for the gateway fallback of a stored customer', async () => {
      const client = mockClient();
      vi.spyOn(mollieOffSession, 'getMollieGateway').mockResolvedValue(
        client as any
      );

      await mollieOffSession.createGatewayIntent({
        ...defaultCreatePaymentIntentProps,
        saveCustomer: false,
        customerID: 'cst_old',
      });

      expect(client.payments.create).toHaveBeenCalledWith(
        expect.objectContaining({ sequenceType: 'first' })
      );
    });
  });

  describe('createOffsiteTransactionIntent', () => {
    it('should return no payment url for valid offsession customer', async () => {
      const props = structuredClone(defaultCreatePaymentIntentProps);
      props.customerID = '22';

      const mockClient = {
        customerPayments: {
          create: vi.fn().mockResolvedValue({
            customerId: '22',
            id: 'test_payment_id',
            status: 'paid',
            getCheckoutUrl: () => '',
          }),
        },
      };

      vi.spyOn(mollieOffSession, 'getMollieGateway').mockResolvedValue(
        mockClient as any
      );
      expect(
        await mollieOffSession.createOffsiteTransactionIntent(props)
      ).toEqual({
        intentData:
          '{"customerId":"22","id":"test_payment_id","status":"paid"}',
        intentID: 'test_payment_id',
        intentSecret: '',
        state: 'paid',
      });
    });
    it('should invalid intent', async () => {
      // Workaround to make linter happy :-)
      const x = 'tt';
      (
        (await mollieOffSession.getMollieGateway()).customerPayments
          .create as Mock
      ).mockImplementationOnce(() =>
        Promise.resolve({
          customerId: '22',
          id: 'test_payment_id',
          status: 'paid',
          getCheckoutUrl: () => '',
        })
      );
      expect(
        await mollieOffSession.createOffsiteTransactionIntent(
          defaultCreatePaymentIntentProps
        )
      ).toEqual({
        errorCode: 'error',
        intentData: 'error',
        intentID: 'error',
        intentSecret: '',
        state: 'requiresUserAction',
      });
    });
  });

  describe('checkIntentStatus', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('offsession paid payment', async () => {
      const intent: CheckIntentProps = { intentID: '1', paymentID: '1' };

      const mockClient = {
        payments: {
          get: vi.fn().mockResolvedValue({
            id: 'test_payment_id',
            status: 'paid',
            customerId: 'customer_id',
            metadata: { paymentID: '22' },
          }),
        },
      };

      vi.spyOn(mollieOffSession, 'getMollieGateway').mockResolvedValue(
        mockClient as any
      );

      await expect(mollieOffSession.checkIntentStatus(intent)).resolves.toEqual(
        {
          customerID: 'customer_id',
          paymentData:
            '{"id":"test_payment_id","status":"paid","customerId":"customer_id","metadata":{"paymentID":"22"}}',
          paymentID: '22',
          state: 'paid',
        }
      );
    });

    it('offsession failed payment', async () => {
      const intent: CheckIntentProps = { intentID: '1', paymentID: '1' };

      const mockClient = {
        payments: {
          get: vi.fn().mockResolvedValue({
            id: 'test_payment_id',
            status: 'failed',
            customerId: 'customer_id',
            metadata: { paymentID: '22' },
          }),
        },
      };

      vi.spyOn(mollieOffSession, 'getMollieGateway').mockResolvedValue(
        mockClient as any
      );

      await expect(mollieOffSession.checkIntentStatus(intent)).resolves.toEqual(
        {
          customerID: 'customer_id',
          paymentData:
            '{"id":"test_payment_id","status":"failed","customerId":"customer_id","metadata":{"paymentID":"22"}}',
          paymentID: '22',
          state: 'requiresUserAction',
        }
      );
    });

    it('onsession paid payment', async () => {
      const intent: CheckIntentProps = { intentID: '1', paymentID: '1' };

      const mockClient = {
        payments: {
          get: vi.fn().mockResolvedValue({
            id: 'test_payment_id',
            status: 'paid',
            metadata: { paymentID: '22' },
          }),
        },
      };

      vi.spyOn(mollieOnSession, 'getMollieGateway').mockResolvedValue(
        mockClient as any
      );

      await expect(mollieOnSession.checkIntentStatus(intent)).resolves.toEqual({
        customerID: undefined,
        paymentData:
          '{"id":"test_payment_id","status":"paid","metadata":{"paymentID":"22"}}',
        paymentID: '22',
        state: 'paid',
      });
    });

    it('missing paymentID', async () => {
      const intent: CheckIntentProps = { intentID: '1', paymentID: '1' };

      const mockClient = {
        payments: {
          get: vi.fn().mockResolvedValue({
            id: 'test_payment_id',
            status: 'paid',
            metadata: { email: 'admin@wepublish.ch' }, // no paymentID
          }),
        },
      };

      vi.spyOn(mollieOffSession, 'getMollieGateway').mockResolvedValue(
        mockClient as any
      );

      await expect(mollieOffSession.checkIntentStatus(intent)).rejects.toThrow(
        'empty paymentID'
      );
    });
  });

  describe('updatePaymentWithIntentState reactivation', () => {
    const buildPrismaMock = (deactivationReason: string | null) => {
      const periodEnd = new Date('2027-01-01');
      return {
        payment: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'pay-1',
            invoiceID: 'inv-1',
            intentData: null,
            intentSecret: null,
            intentID: 'intent-1',
            paymentMethodID: 'pm-1',
          }),
          update: vi.fn().mockResolvedValue({ id: 'pay-1' }),
        },
        invoice: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'inv-1',
            subscriptionID: 'sub-1',
            canceledAt: new Date('2026-06-01'),
          }),
          update: vi.fn().mockResolvedValue({}),
        },
        subscription: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'sub-1',
            periods: [{ invoiceID: 'inv-1', endsAt: periodEnd }],
            deactivation:
              deactivationReason === null ? null : (
                { reason: deactivationReason }
              ),
          }),
          update: vi.fn().mockResolvedValue({}),
        },
        subscriptionDeactivation: {
          deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
      };
    };

    it('reactivates a subscription deactivated for an unpaid invoice when the payment finally settles', async () => {
      const prismaMock = buildPrismaMock(
        SubscriptionDeactivationReason.invoiceNotPaid
      );
      const provider = new MolliePaymentProvider({
        id: 'mollie',
        incomingRequestHandler: bodyParser.urlencoded({ extended: true }),
        prisma: prismaMock as unknown as PrismaClient,
        ...(await cacheWith({ offSessionPayments: true })),
      });

      await provider.updatePaymentWithIntentState({
        intentState: {
          paymentID: 'pay-1',
          state: PaymentState.paid,
          paymentData: '{}',
        } as IntentState,
      });

      expect(prismaMock.invoice.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'inv-1' },
          data: expect.objectContaining({ canceledAt: null }),
        })
      );
      expect(
        prismaMock.subscriptionDeactivation.deleteMany
      ).toHaveBeenCalledWith({ where: { subscriptionID: 'sub-1' } });
    });

    it('does not reactivate a subscription the user deactivated themselves', async () => {
      const prismaMock = buildPrismaMock(
        SubscriptionDeactivationReason.userSelfDeactivated
      );
      const provider = new MolliePaymentProvider({
        id: 'mollie',
        incomingRequestHandler: bodyParser.urlencoded({ extended: true }),
        prisma: prismaMock as unknown as PrismaClient,
        ...(await cacheWith({ offSessionPayments: true })),
      });

      await provider.updatePaymentWithIntentState({
        intentState: {
          paymentID: 'pay-1',
          state: PaymentState.paid,
          paymentData: '{}',
        } as IntentState,
      });

      expect(
        prismaMock.subscriptionDeactivation.deleteMany
      ).not.toHaveBeenCalled();
    });
  });

  describe('chargeback detection', () => {
    const chargedBackPayment = {
      id: 'tr_1',
      status: 'paid',
      amountChargedBack: { value: '22.00', currency: 'EUR' },
      metadata: { paymentID: '22' },
      customerId: '23',
    };

    it('reports a chargeback from the webhook when the payment was charged back', async () => {
      vi.spyOn(mollieOffSession, 'getMollieGateway').mockResolvedValue({
        payments: { get: vi.fn().mockResolvedValue(chargedBackPayment) },
      } as any);

      const response = await mollieOffSession.webhookForPaymentIntent({
        req: {
          query: { key: 'secret' },
          body: { id: 'tr_1' },
        } as unknown as NodeRequest,
      });

      expect(response.paymentStates?.[0]?.state).toEqual(
        PaymentState.chargeback
      );
    });

    it('reports a chargeback from checkIntentStatus when the payment was charged back', async () => {
      vi.spyOn(mollieOffSession, 'getMollieGateway').mockResolvedValue({
        payments: { get: vi.fn().mockResolvedValue(chargedBackPayment) },
      } as any);

      const result = await mollieOffSession.checkIntentStatus({
        intentID: 'tr_1',
        paymentID: '22',
      });

      expect(result.state).toEqual(PaymentState.chargeback);
    });
  });

  describe('updatePaymentWithIntentState chargeback', () => {
    const buildPrismaMock = () => {
      const periodStart = new Date('2026-01-02');
      const periodEnd = new Date('2027-01-01');
      return {
        payment: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'pay-1',
            invoiceID: 'inv-1',
            intentData: null,
            intentSecret: null,
            intentID: 'intent-1',
            paymentMethodID: 'pm-1',
          }),
          update: vi.fn().mockResolvedValue({ id: 'pay-1' }),
        },
        invoice: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'inv-1',
            subscriptionID: 'sub-1',
            paidAt: new Date('2026-01-02'),
            canceledAt: null,
          }),
          update: vi.fn().mockResolvedValue({}),
        },
        subscription: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'sub-1',
            periods: [
              { invoiceID: 'inv-1', startsAt: periodStart, endsAt: periodEnd },
            ],
            deactivation: null,
          }),
          update: vi.fn().mockResolvedValue({}),
        },
        subscriptionDeactivation: {
          deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
          upsert: vi.fn().mockResolvedValue({}),
        },
      };
    };

    let cache: Pick<PaymentProviderProps, 'kv' | 'resets'>;

    beforeEach(async () => {
      cache = await cacheWith({ offSessionPayments: true });
    });

    const buildProvider = (prismaMock: unknown) =>
      new MolliePaymentProvider({
        id: 'mollie',
        incomingRequestHandler: bodyParser.urlencoded({ extended: true }),
        prisma: prismaMock as PrismaClient,
        ...cache,
      });

    it('reverses the invoice and rolls the paid period back on a chargeback', async () => {
      const prismaMock = buildPrismaMock();

      await buildProvider(prismaMock).updatePaymentWithIntentState({
        intentState: {
          paymentID: 'pay-1',
          state: PaymentState.chargeback,
          paymentData: '{}',
        } as IntentState,
      });

      expect(prismaMock.invoice.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'inv-1' },
          data: expect.objectContaining({ paidAt: null }),
        })
      );
      expect(prismaMock.subscription.update).toHaveBeenCalledWith({
        where: { id: 'sub-1' },
        data: { paidUntil: new Date('2026-01-01') },
      });
    });

    it('deactivates the subscription with the chargeback reason', async () => {
      const prismaMock = buildPrismaMock();

      await buildProvider(prismaMock).updatePaymentWithIntentState({
        intentState: {
          paymentID: 'pay-1',
          state: PaymentState.chargeback,
          paymentData: '{}',
        } as IntentState,
      });

      expect(prismaMock.subscriptionDeactivation.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { subscriptionID: 'sub-1' },
          create: expect.objectContaining({
            subscriptionID: 'sub-1',
            reason: SubscriptionDeactivationReason.chargeback,
          }),
          update: expect.objectContaining({
            reason: SubscriptionDeactivationReason.chargeback,
          }),
        })
      );
    });
  });
});
