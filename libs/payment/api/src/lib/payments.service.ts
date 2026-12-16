import {
  InvoiceWithItems,
  PaymentProvider,
  UpdatePaymentWithIntentStateProps,
} from './payment-provider/payment-provider';
import {
  MemberPlan,
  Payment,
  PaymentMethod,
  PaymentState,
  PrismaClient,
  Subscription,
} from '@prisma/client';
import { sub } from 'date-fns';
import { GraphQLError } from 'graphql/index';
import {
  PaymentFromInvoiceInput,
  PaymentFromSubscriptionArgs,
  SetPaymentProviderCustomersArgs,
} from './payment.model';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { SESSION_CACHE_NAMESPACE } from '@wepublish/authentication/api';
import { NamespaceResets } from '@wepublish/kv-ttl-cache/api';
import {
  PAYMENT_METHOD_CONFIG,
  PaymentMethodConfig,
} from './payment-method/payment-method.config';
import { InvoicePaidNotifier } from './invoice-paid.listener';
import { ErrorCode } from '@wepublish/errors';
import { logger } from '@wepublish/utils/api';
import {
  isPaymentMethodRetired,
  retiredPaymentProviderIds,
} from './payment-provider/retired-payment-providers';
import { isSellableInvoice, sellableTotal } from './sellable/sellable-invoice';
import { SellableRegistry } from './sellable/sellable-registry.service';
import { WebhookContext } from '@wepublish/webhook/api';
import {
  SubscriptionCancelledWebhook,
  SubscriptionReactivatedWebhook,
} from './subscription-webhook-events';

interface CreatePaymentWithProvider {
  paymentMethodID: string;
  invoice: InvoiceWithItems;
  saveCustomer: boolean;
  successURL?: string;
  failureURL?: string;
  userId?: string;
  migrateToTargetPaymentMethodID?: string;
}

/** The subscription whose invoice the payment of an intent state pays. */
const subscriptionOfIntent = async ({
  prisma,
  args: [, { intentState }],
}: WebhookContext<[PaymentProvider, UpdatePaymentWithIntentStateProps]>) => {
  const payment = await prisma.payment.findUnique({
    where: { id: intentState.paymentID },
    select: { invoiceID: true },
  });
  const invoice =
    payment &&
    (await prisma.invoice.findUnique({
      where: { id: payment.invoiceID },
      select: { subscriptionID: true },
    }));

  return invoice?.subscriptionID;
};

/** Customers setPaymentProviderCustomers stores per call. */
export const MAX_CUSTOMERS_PER_CALL = 500;

interface StartIntent {
  paymentProvider: PaymentProvider;
  paymentMethod: PaymentMethod;
  invoice: InvoiceWithItems;
  saveCustomer: boolean;
  customerID?: string;
  successURL?: string;
  failureURL?: string;
}

export interface CreateStandaloneInvoicePayment {
  invoice: InvoiceWithItems;
  paymentMethodID: string;
  successURL?: string;
  failureURL?: string;
}

export interface StandalonePaymentMethod {
  paymentMethod: PaymentMethod;
  paymentProvider: PaymentProvider;
}

const STANDALONE_PAYMENT_METHOD_REJECTED =
  'Payment method cannot be used for this purchase';

const isZeroTotal = (invoice: InvoiceWithItems) =>
  sellableTotal(invoice.items) <= 0;

@Injectable()
export class PaymentsService {
  private readonly paymentProviders = this.config.paymentProviders;
  private readonly logger = new Logger('PaymentsService');

  constructor(
    private prisma: PrismaClient,
    @Inject(PAYMENT_METHOD_CONFIG)
    private config: PaymentMethodConfig,
    private invoicePaidNotifier: InvoicePaidNotifier,
    private resets: NamespaceResets,
    private sellables: SellableRegistry
  ) {}

  getProviders() {
    return this.paymentProviders;
  }

  /**
   * Has a provider store what it learned about a payment. Call this, not the
   * provider's `updatePaymentWithIntentState`: a late payment lifts an
   * unpaid deactivation and a chargeback records one, and the webhooks for
   * that hang here. The providers are built outside dependency injection
   * and know nothing of webhooks.
   */
  @SubscriptionReactivatedWebhook(subscriptionOfIntent, 'payment')
  @SubscriptionCancelledWebhook(subscriptionOfIntent)
  async applyIntentState(
    provider: PaymentProvider,
    props: UpdatePaymentWithIntentStateProps
  ): Promise<Payment> {
    return provider.updatePaymentWithIntentState(props);
  }

  /**
   * Stores which customer of `paymentProviderId` each user is — the token or
   * contact renewals are charged or invoiced with (for bexio the contact id) —
   * replacing the user's previous one of that provider. For data corrections,
   * e.g. linking imported readers to their bexio contacts; users that do not
   * exist are skipped. Returns how many users were updated.
   */
  async setPaymentProviderCustomers({
    paymentProviderId,
    customers,
  }: SetPaymentProviderCustomersArgs) {
    if (!this.findById(paymentProviderId)) {
      throw new NotFoundException('PaymentProvider', paymentProviderId);
    }

    if (!customers.length || customers.length > MAX_CUSTOMERS_PER_CALL) {
      throw new BadRequestException(
        `Pass between 1 and ${MAX_CUSTOMERS_PER_CALL} customers`
      );
    }

    if (new Set(customers.map(c => c.userId)).size !== customers.length) {
      throw new BadRequestException('Each user can only be passed once');
    }

    if (customers.some(c => !c.customerId.trim())) {
      throw new BadRequestException('Every customer needs an id');
    }

    const existing = new Set(
      (
        await this.prisma.user.findMany({
          where: { id: { in: customers.map(c => c.userId) } },
          select: { id: true },
        })
      ).map(user => user.id)
    );
    const updates = customers
      .filter(c => existing.has(c.userId))
      .map(({ userId, customerId }) =>
        this.prisma.user.update({
          where: { id: userId },
          data: {
            paymentProviderCustomers: {
              deleteMany: { paymentProviderID: paymentProviderId },
              create: {
                paymentProviderID: paymentProviderId,
                customerID: customerId.trim(),
              },
            },
          },
        })
      );

    await this.prisma.$transaction(updates);
    // sessions carry the customers
    await this.resets.reset(SESSION_CACHE_NAMESPACE);

    return updates.length;
  }

  findById(id: string) {
    return this.paymentProviders.find(p => p.id === id);
  }

  findByInvoiceId(invoiceID: string) {
    return this.prisma.payment.findMany({
      where: {
        invoiceID,
      },
    });
  }

  async findPaymentProviderByPaymentMethodeId(
    id: string
  ): Promise<PaymentProvider | undefined> {
    const paymentMethode = await this.prisma.paymentMethod.findUnique({
      where: {
        id,
      },
    });

    if (!paymentMethode) {
      return undefined;
    }

    return this.paymentProviders.find(
      p => p.id === paymentMethode.paymentProviderID
    );
  }

  async createPaymentFromInvoice(
    userId: string,
    input: PaymentFromInvoiceInput
  ) {
    const {
      invoiceID,
      paymentMethodID,
      paymentMethodSlug,
      successURL,
      failureURL,
    } = input;

    if (
      (paymentMethodID == null && paymentMethodSlug == null) ||
      (paymentMethodID != null && paymentMethodSlug != null)
    ) {
      throw new BadRequestException(
        'You must provide either `paymentMethodID` or `paymentMethodSlug`.'
      );
    }

    const paymentMethod = await this.prisma.paymentMethod.findFirst({
      where: {
        id: paymentMethodID ? paymentMethodID : undefined,
        slug: paymentMethodID ? undefined : paymentMethodSlug,
        active: true,
      },
    });

    if (!paymentMethod) {
      throw new BadRequestException(
        `PaymentMethod not found ${paymentMethodID || paymentMethodSlug}`
      );
    }

    const invoice = await this.prisma.invoice.findUnique({
      where: {
        id: invoiceID,
      },
      include: {
        items: true,
      },
    });

    if (!invoice) {
      throw new BadRequestException(`Invoice not found ${invoiceID}`);
    }

    if (!invoice.subscriptionID) {
      if (invoice.userID !== userId || !isSellableInvoice(invoice)) {
        throw new BadRequestException(`Invoice not found ${invoiceID}`);
      }

      return this.createStandaloneInvoicePayment({
        invoice,
        paymentMethodID: paymentMethod.id,
        successURL,
        failureURL,
      });
    }

    if (invoice.paidAt || invoice.canceledAt) {
      throw new BadRequestException(
        `Invoice with id ${invoiceID} is already paid or canceled!`
      );
    }

    const subscription = await this.prisma.subscription.findUnique({
      where: {
        id: invoice.subscriptionID || undefined,
      },
      include: {
        deactivation: true,
        periods: true,
        memberPlan: true,
      },
    });

    if (!subscription || subscription.userID !== userId) {
      throw new BadRequestException(`Invoice not found ${invoiceID}`);
    }

    await this.assertNoRunningPayment(invoiceID);

    return await this.createPaymentWithProvider({
      paymentMethodID: paymentMethod.id,
      invoice,
      saveCustomer: true,
      successURL,
      failureURL,
      userId,
      migrateToTargetPaymentMethodID:
        subscription.memberPlan.migrateToTargetPaymentMethodID ?? undefined,
    });
  }

  private async assertNoRunningPayment(invoiceID: string) {
    // Prevent multiple payment of same invoice!
    const blockingPayment = await this.prisma.payment.findFirst({
      where: {
        invoiceID,
        state: {
          in: [
            PaymentState.created,
            PaymentState.submitted,
            PaymentState.processing,
          ],
        },
        createdAt: {
          gte: sub(new Date(), { minutes: 1 }),
        },
      },
    });
    if (blockingPayment) {
      logger('paymentsService').warn(
        `Blocked duplicate payment attempt for invoice ${invoiceID}: payment ${blockingPayment.id} is still pending`
      );
      throw new BadRequestException(ErrorCode.PaymentAlreadyRunning);
    }
  }

  async assertStandalonePaymentMethod(
    paymentMethodId: string
  ): Promise<StandalonePaymentMethod> {
    const paymentMethod = await this.prisma.paymentMethod.findUnique({
      where: {
        id: paymentMethodId,
        active: true,
      },
    });
    const paymentProvider =
      paymentMethod &&
      this.paymentProviders.find(
        pp => pp.id === paymentMethod.paymentProviderID
      );

    if (
      !paymentMethod ||
      !paymentProvider ||
      (await isPaymentMethodRetired(this.prisma, paymentMethod)) ||
      !paymentProvider.supportsStandaloneInvoices
    ) {
      throw new BadRequestException(STANDALONE_PAYMENT_METHOD_REJECTED);
    }

    return { paymentMethod, paymentProvider };
  }

  async getStandalonePaymentMethods(ids: string[]): Promise<PaymentMethod[]> {
    if (!ids.length) {
      return [];
    }

    const [paymentMethods, retired] = await Promise.all([
      this.prisma.paymentMethod.findMany({
        where: {
          id: { in: ids },
          active: true,
        },
      }),
      retiredPaymentProviderIds(this.prisma),
    ]);

    return paymentMethods
      .filter(
        ({ paymentProviderID }) =>
          !retired.has(paymentProviderID) &&
          this.paymentProviders.some(
            pp => pp.id === paymentProviderID && pp.supportsStandaloneInvoices
          )
      )
      .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  }

  async createStandaloneInvoicePayment({
    invoice,
    paymentMethodID,
    successURL,
    failureURL,
  }: CreateStandaloneInvoicePayment): Promise<Payment> {
    if (invoice.subscriptionID) {
      throw new BadRequestException(
        `Invoice ${invoice.id} belongs to a subscription`
      );
    }

    if (!invoice.userID) {
      throw new BadRequestException(`Invoice ${invoice.id} has no buyer`);
    }

    if (!isSellableInvoice(invoice)) {
      throw new BadRequestException(`Invoice ${invoice.id} sells nothing`);
    }

    if (invoice.paidAt || invoice.canceledAt) {
      throw new BadRequestException(
        `Invoice with id ${invoice.id} is already paid or canceled!`
      );
    }

    const { paymentMethod, paymentProvider } =
      await this.assertStandalonePaymentMethod(paymentMethodID);

    await this.assertSellablesAvailable(invoice);
    await this.assertSellablesAllowPaymentMethod(invoice, paymentMethod.id);
    await this.assertNoRunningPayment(invoice.id);

    return this.startIntent({
      paymentProvider,
      paymentMethod,
      invoice,
      saveCustomer: false,
      customerID: undefined,
      successURL: this.decorateUrlWithInvoiceInformation(successURL, invoice),
      failureURL: this.decorateUrlWithInvoiceInformation(failureURL, invoice),
    });
  }

  private sellableHandler(invoice: InvoiceWithItems) {
    return invoice.sellableKind ?
        this.sellables.get(invoice.sellableKind)
      : undefined;
  }

  private async assertSellablesAvailable(invoice: InvoiceWithItems) {
    const handler = this.sellableHandler(invoice);

    if (handler?.isAvailable && !(await handler.isAvailable())) {
      throw new ForbiddenException('This purchase is currently not available');
    }
  }

  private async assertSellablesAllowPaymentMethod(
    invoice: InvoiceWithItems,
    paymentMethodId: string
  ) {
    const handler = this.sellableHandler(invoice);

    if (!handler?.allowedPaymentMethodIds) {
      return;
    }

    for (const item of invoice.items) {
      const allowed = await handler.allowedPaymentMethodIds(item, invoice);

      if (allowed && !allowed.includes(paymentMethodId)) {
        throw new BadRequestException(STANDALONE_PAYMENT_METHOD_REJECTED);
      }
    }
  }

  async createPaymentFromSubscription(
    userId: string,
    { subscriptionId, successURL, failureURL }: PaymentFromSubscriptionArgs
  ) {
    const invoice = await this.prisma.invoice.findFirst({
      where: {
        subscriptionID: subscriptionId,
        paidAt: null,
        canceledAt: null,
      },
      include: {
        items: true,
        subscription: {
          include: {
            memberPlan: true,
          },
        },
      },
    });

    if (!invoice) {
      throw new BadRequestException(
        `Unpaid Invoice not found ${subscriptionId}`
      );
    }

    if (invoice.subscription?.userID !== userId) {
      throw new BadRequestException(`Subscription not found ${subscriptionId}`);
    }

    return await this.createPaymentWithProvider({
      paymentMethodID: invoice.subscription?.paymentMethodID,
      invoice,
      saveCustomer: true,
      successURL,
      failureURL,
      migrateToTargetPaymentMethodID:
        invoice.subscription?.memberPlan.migrateToTargetPaymentMethodID ??
        undefined,
    });
  }

  private decorateUrlWithSubscriptionInformation(
    url: string | undefined,
    subscription: Subscription & { memberPlan: MemberPlan },
    invoice: InvoiceWithItems
  ) {
    let parsedUrl: URL;

    try {
      parsedUrl = new URL(url ?? '');
    } catch {
      return url;
    }

    parsedUrl.searchParams.set('memberPlan', subscription.memberPlan.slug);
    parsedUrl.searchParams.set(
      'productType',
      subscription.memberPlan.productType
    );
    parsedUrl.searchParams.set(
      'monthlyAmount',
      (subscription.monthlyAmount / 100).toString()
    );
    parsedUrl.searchParams.set('currency', subscription.currency);
    parsedUrl.searchParams.set(
      'amount',
      (
        invoice.items.reduce((acc, current) => acc + current.amount, 0) / 100
      ).toString()
    );
    parsedUrl.searchParams.set('periodicity', subscription.paymentPeriodicity);
    parsedUrl.searchParams.set('subscriptionId', subscription.id);

    return parsedUrl.toString();
  }

  private decorateUrlWithInvoiceInformation(
    url: string | undefined,
    invoice: InvoiceWithItems
  ) {
    let parsedUrl: URL;

    try {
      parsedUrl = new URL(url ?? '');
    } catch {
      return url;
    }

    parsedUrl.searchParams.set('invoiceId', invoice.id);
    parsedUrl.searchParams.set(
      'amount',
      (sellableTotal(invoice.items) / 100).toString()
    );
    parsedUrl.searchParams.set('currency', invoice.currency);

    if (invoice.sellableKind) {
      parsedUrl.searchParams.set('sellableKind', invoice.sellableKind);
    }

    return parsedUrl.toString();
  }

  async createPaymentWithProvider({
    paymentMethodID,
    invoice,
    saveCustomer,
    failureURL,
    successURL,
    userId,
    migrateToTargetPaymentMethodID,
  }: CreatePaymentWithProvider): Promise<Payment> {
    const paymentMethod = await this.prisma.paymentMethod.findUnique({
      where: {
        id: migrateToTargetPaymentMethodID || paymentMethodID,
        active: true,
      },
    });

    if (!paymentMethod) {
      throw new Error('Payment method not found');
    }

    const paymentProvider = this.paymentProviders.find(
      pp => pp.id === paymentMethod.paymentProviderID
    );

    if (!paymentProvider) {
      throw new Error('paymentProvider not found');
    }

    if (!invoice.subscriptionID) {
      throw new Error('Subscription not found');
    }

    /**
     * Gradually migrate subscription's payment method.
     * Mainly used in mutation.public.ts
     * Requirements written down here https://wepublish.atlassian.net/browse/TSRI-98
     */
    if (migrateToTargetPaymentMethodID) {
      await this.prisma.subscription.update({
        data: {
          paymentMethodID: migrateToTargetPaymentMethodID || '',
        },
        where: {
          id: invoice.subscriptionID || undefined,
        },
      });
    }
    const subscription = await this.prisma.subscription.update({
      data: {
        confirmed: true,
      },
      where: {
        id: invoice.subscriptionID || undefined,
      },
      include: {
        memberPlan: true,
      },
    });

    const customer =
      userId && !isZeroTotal(invoice) ?
        await this.prisma.paymentProviderCustomer.findFirst({
          where: {
            userId,
            paymentProviderID: paymentMethod.paymentProviderID,
          },
        })
      : null;

    return this.startIntent({
      paymentProvider,
      paymentMethod,
      invoice,
      saveCustomer,
      customerID: customer?.customerID,
      successURL: this.decorateUrlWithSubscriptionInformation(
        successURL,
        subscription,
        invoice
      ),
      failureURL: this.decorateUrlWithSubscriptionInformation(
        failureURL,
        subscription,
        invoice
      ),
    });
  }

  private async startIntent({
    paymentProvider,
    paymentMethod,
    invoice,
    saveCustomer,
    customerID,
    successURL,
    failureURL,
  }: StartIntent): Promise<Payment> {
    if (isZeroTotal(invoice)) {
      return this.settleWithoutCharge(paymentProvider, paymentMethod, invoice);
    }

    const payment = await this.prisma.payment.create({
      data: {
        paymentMethodID: paymentMethod.id,
        invoiceID: invoice.id,
        state: PaymentState.created,
      },
    });

    const intent = await paymentProvider.createIntent({
      paymentID: payment.id,
      invoice,
      currency: invoice.currency,
      saveCustomer,
      successURL,
      failureURL,
      customerID,
    });

    const updatedPayment = await this.prisma.payment.update({
      where: { id: payment.id },
      data: {
        state: intent.state,
        intentID: `${intent.intentID}`,
        intentData: intent.intentData,
        intentSecret: intent.intentSecret,
        paymentData: intent.paymentData,
        paymentMethodID: payment.paymentMethodID,
        invoiceID: payment.invoiceID,
      },
    });

    // Mark invoice as paid
    if (intent.state === PaymentState.paid) {
      const intentState = await paymentProvider.checkIntentStatus({
        intentID: updatedPayment.intentID ?? '',
        paymentID: updatedPayment.id,
      });

      if (intentState) {
        await this.applyIntentState(paymentProvider, { intentState });
        await this.invoicePaidNotifier.notify(updatedPayment.invoiceID);
      }
    }

    if (intent.errorCode) {
      throw new GraphQLError(intent.errorCode || 'Unknown error');
    }

    return updatedPayment as Payment;
  }

  async assertSubscriptionInvoiceSettleable(invoiceId: string): Promise<void> {
    await this.subscriptionInvoiceToSettle(invoiceId);
  }

  async settleSubscriptionInvoiceWithoutCharge(
    invoiceId: string
  ): Promise<Payment> {
    const { invoice, paymentMethod, paymentProvider } =
      await this.subscriptionInvoiceToSettle(invoiceId);
    const processing = await this.prisma.payment.findMany({
      where: { invoiceID: invoice.id, state: PaymentState.processing },
      select: { id: true },
    });

    if (processing.length) {
      const paymentIds = processing.map(({ id }) => id).join(', ');

      this.logger.warn(
        `Paying invoice ${invoice.id} without a charge while these payments of it are still processing: ${paymentIds}. Refund any of them that gets paid.`
      );
    }

    return this.settleWithoutCharge(paymentProvider, paymentMethod, invoice);
  }

  private async subscriptionInvoiceToSettle(invoiceId: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { items: true },
    });

    if (
      !invoice?.subscriptionID ||
      isSellableInvoice(invoice) ||
      invoice.paidAt ||
      invoice.canceledAt
    ) {
      throw new BadRequestException(
        `Invoice ${invoiceId} is not an open subscription invoice`
      );
    }

    const subscription = await this.prisma.subscription.findUnique({
      where: { id: invoice.subscriptionID },
    });

    if (!subscription) {
      throw new BadRequestException(
        `Invoice ${invoiceId} is not an open subscription invoice`
      );
    }

    await this.assertNoRunningPayment(invoice.id);

    const { paymentMethod, paymentProvider } = await this.paymentMethodToSettle(
      subscription.paymentMethodID
    );

    return { invoice, paymentMethod, paymentProvider };
  }

  async assertPaymentMethodSettleableWithoutCharge(
    paymentMethodId: string
  ): Promise<void> {
    await this.paymentMethodToSettle(paymentMethodId);
  }

  private async paymentMethodToSettle(paymentMethodId: string) {
    const paymentMethod = await this.prisma.paymentMethod.findUnique({
      where: { id: paymentMethodId },
    });
    const paymentProvider =
      paymentMethod && this.findById(paymentMethod.paymentProviderID);

    if (!paymentMethod || !paymentProvider) {
      throw new BadRequestException('paymentProvider not found');
    }

    if (paymentProvider.remoteManagedSubscription) {
      throw new BadRequestException(
        `Payment method ${paymentMethodId} is charged by its payment provider`
      );
    }

    return { paymentMethod, paymentProvider };
  }

  private async settleWithoutCharge(
    paymentProvider: PaymentProvider,
    paymentMethod: PaymentMethod,
    invoice: InvoiceWithItems
  ): Promise<Payment> {
    const payment = await this.prisma.payment.create({
      data: {
        paymentMethodID: paymentMethod.id,
        invoiceID: invoice.id,
        state: PaymentState.paid,
        intentSecret: '',
      },
    });

    await this.applyIntentState(paymentProvider, {
      intentState: { paymentID: payment.id, state: PaymentState.paid },
    });
    await this.invoicePaidNotifier.notify(invoice.id);

    return payment;
  }
}
