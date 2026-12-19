import {
  Currency,
  Invoice,
  InvoiceItem,
  MailChannel,
  PaymentProviderType,
  Payment,
  PaymentState,
  PrismaClient,
  SettingPaymentProvider,
  Subscription,
  SubscriptionDeactivationReason,
} from '@prisma/client';
import bodyParser from 'body-parser';
import { NextHandleFunction } from 'connect';
import type { NodeRequest } from '@nestjs/platform-node';
import DataLoader from 'dataloader';
import { timingSafeEqual } from 'crypto';
import { sub } from 'date-fns';
import { NamespacedCache, NamespaceResets } from '@wepublish/kv-ttl-cache/api';
import { SESSION_CACHE_NAMESPACE } from '@wepublish/authentication/api';
import { SecretCrypto } from '@wepublish/settings/api';
import {
  isSellableInvoice,
  settleSellableInvoice,
} from '../sellable/sellable-invoice';

export type InvoiceWithItems = Invoice & {
  items: InvoiceItem[];
};

export type InvoicesByID = DataLoader<string, InvoiceWithItems | null>;
export type PaymentsByID = DataLoader<string, Payment | null>;

export interface WebhookForPaymentIntentProps {
  req: NodeRequest;
}

export interface IntentState {
  paymentID: string;
  state: PaymentState;
  paidAt?: Date;
  paymentData?: string;
  customerID?: string;
}

export interface CreatePaymentIntentProps {
  paymentID: string;
  invoice: InvoiceWithItems;
  currency: Currency;
  saveCustomer: boolean;
  customerID?: string;
  successURL?: string;
  failureURL?: string;
  backgroundTask?: boolean;
}

export interface CheckIntentProps {
  intentID: string;
  paymentID: string;
}

export interface UpdateRemoteSubscriptionAmountProps {
  newAmount: number;
  subscription: Subscription;
}

export interface CancelRemoteSubscriptionProps {
  subscription: Subscription;
}

export interface CreateRemoteInvoiceProps {
  subscription: Subscription;
  invoice: Invoice & { items: InvoiceItem[] };
  /**
   * How the reader gets the invoice: emailed by the provider (the default) or
   * printed by we.publish, in which case the provider hands back the pdf
   * instead of sending anything.
   */
  channel?: MailChannel;
}

/** A file the provider rendered for the invoice, for we.publish to deliver. */
export interface RemoteInvoiceDocument {
  content: Buffer;
  name: string;
  mime: string;
}

/**
 * What a provider created for a renewal invoice. The intent carries the
 * provider's invoice id so the payment can be polled; `deliveryError` is set
 * when the invoice exists at the provider but could not be issued, rendered or
 * sent — the caller must not create it again.
 */
export interface RemoteInvoiceResult {
  intent: Intent;
  document?: RemoteInvoiceDocument;
  deliveryError?: string;
}

export interface RenderRemoteInvoiceProps {
  /** Holds the provider's id of the invoice, see `createRemoteInvoice`. */
  payment: Payment;
}

export interface UpdatePaymentWithIntentStateProps {
  intentState: IntentState;
}

export interface WebhookUpdatesProps {
  payment: Payment;
  body: any;
  headers: any;
}

export interface GetInvoiceIDFromWebhookProps {
  body: any;
  headers: any;
}

export interface Intent {
  intentID: string;
  intentSecret: string;
  state: PaymentState;
  paidAt?: Date;
  intentData?: string;
  paymentData?: string;
  errorCode?: string;
  awaitsConfirmation?: boolean;
}

/**
 * Outcome of authorizing a payment method without charging it: the reader
 * confirms the payment method once so later renewals can be charged off
 * session. Some providers need a small hold for that, which is released and
 * never captured.
 */
export type AuthorizationOutcome = 'authorized' | 'processing' | 'failed';

export interface AuthorizationState {
  /** The SubscriptionPaymentMethodChange the authorization belongs to. */
  changeID: string;
  state: AuthorizationOutcome;
  /** Token to charge renewals with, stored like the customer of a payment. */
  customerID?: string;
  intentData?: string;
}

export interface CreateAuthorizationIntentProps {
  changeID: string;
  currency: Currency;
  /** A customer the provider already knows, to attach the authorization to. */
  customerID?: string;
  /** The reader's e-mail, for providers that create a customer with it. */
  email?: string;
  successURL?: string;
  failureURL?: string;
}

export interface AuthorizationIntent {
  intentID: string;
  /** A redirect URL or, for Stripe, the SetupIntent's client secret. */
  intentSecret: string;
  state: AuthorizationOutcome;
  /** Amount held for the authorization in cents; never captured. */
  amount: number;
  intentData?: string;
}

export interface CheckAuthorizationProps {
  intentID: string;
  changeID: string;
}

export interface ReleaseAuthorizationProps {
  intentID: string;
}

export type WebhookResponse = {
  status: number;
  message?: string;
  paymentStates?: IntentState[];
  authorizationStates?: AuthorizationState[];
  /** Answer with this page instead of `message` (a provider's own checkout). */
  html?: string;
  /** Send the browser here once the payment states are applied. */
  redirectUrl?: string;
};

export interface PaymentProvider {
  id: string;
  remoteManagedSubscription: boolean;
  readonly supportsStandaloneInvoices: boolean;
  /**
   * The provider answers every payment with «paid» and never takes money (free
   * subscriptions). An invoice on it is settled as soon as it exists.
   */
  settlesWithoutCharge?: boolean;

  incomingRequestHandler: NextHandleFunction;

  webhookForPaymentIntent(
    props: WebhookForPaymentIntentProps
  ): Promise<WebhookResponse>;

  createIntent(props: CreatePaymentIntentProps): Promise<Intent>;

  checkIntentStatus(props: CheckIntentProps): Promise<IntentState | null>;

  updatePaymentWithIntentState(
    props: UpdatePaymentWithIntentStateProps
  ): Promise<Payment>;

  updateRemoteSubscriptionAmount(
    props: UpdateRemoteSubscriptionAmountProps
  ): Promise<void>;

  cancelRemoteSubscription(props: CancelRemoteSubscriptionProps): Promise<void>;

  createRemoteInvoice(
    props: CreateRemoteInvoiceProps
  ): Promise<RemoteInvoiceResult | undefined>;

  /** The provider's own pdf of an invoice it created earlier, to print again. */
  renderRemoteInvoice(
    props: RenderRemoteInvoiceProps
  ): Promise<RemoteInvoiceDocument | undefined>;

  /**
   * Records with the provider that we.publish sent the reader an invoice the
   * provider created earlier, for a provider that keeps track of this.
   */
  markRemoteInvoiceSent(props: RenderRemoteInvoiceProps): Promise<void>;

  /**
   * Whether the provider sends the renewal invoices it creates to the reader
   * itself. When not, it hands back each invoice's pdf and we.publish
   * delivers it, by mail or letter; without a pdf there is nothing to send.
   */
  deliversInvoiceItself(): Promise<boolean>;

  getConfig(): Promise<SettingPaymentProvider | null>;

  isOffSession(): Promise<boolean>;

  getName(): Promise<string | null>;

  /** Whether the provider can authorize a payment method without a charge. */
  supportsAuthorization(): boolean;

  createAuthorizationIntent(
    props: CreateAuthorizationIntentProps
  ): Promise<AuthorizationIntent>;

  checkAuthorizationStatus(
    props: CheckAuthorizationProps
  ): Promise<AuthorizationState | null>;

  /** Releases the hold of an authorization, if the provider placed one. */
  releaseAuthorization(props: ReleaseAuthorizationProps): Promise<void>;

  /** Stores the token renewals of this user are charged with. */
  saveCustomer(userID: string, customerID: string): Promise<void>;
}

export interface PaymentProviderProps {
  id: string;
  incomingRequestHandler?: NextHandleFunction;
  prisma: PrismaClient;
  kv: NamespacedCache;
  resets: Pick<NamespaceResets, 'reset'>;
}

export abstract class BasePaymentProvider implements PaymentProvider {
  readonly id: string;
  readonly prisma: PrismaClient;
  readonly kv: NamespacedCache;
  readonly resets: Pick<NamespaceResets, 'reset'>;
  readonly remoteManagedSubscription: boolean = false;
  readonly supportsStandaloneInvoices: boolean = false;
  readonly settlesWithoutCharge: boolean = false;

  readonly incomingRequestHandler: NextHandleFunction;

  protected constructor(props: PaymentProviderProps) {
    this.id = props.id;
    this.incomingRequestHandler =
      props.incomingRequestHandler ?? bodyParser.json();
    this.prisma = props.prisma;
    this.kv = props.kv;
    this.resets = props.resets;
  }

  abstract webhookForPaymentIntent(
    props: WebhookForPaymentIntentProps
  ): Promise<WebhookResponse>;

  abstract createIntent(props: CreatePaymentIntentProps): Promise<Intent>;

  abstract checkIntentStatus(
    props: CheckIntentProps
  ): Promise<IntentState | null>;

  async updateRemoteSubscriptionAmount(
    props: UpdateRemoteSubscriptionAmountProps
  ): Promise<void> {
    return;
  }

  async cancelRemoteSubscription(
    props: CancelRemoteSubscriptionProps
  ): Promise<void> {
    return;
  }

  async getConfig(): Promise<SettingPaymentProvider> {
    const config = await new PaymentProviderConfig(
      this.prisma,
      this.kv,
      this.id
    ).getConfig();
    this.assertConfig(config);
    return config;
  }

  private assertConfig(
    config: SettingPaymentProvider | null
  ): asserts config is SettingPaymentProvider {
    if (!config)
      throw new Error(`PaymentProvider config missing for ${this.id}`);
  }

  protected assertProperty<T>(
    propertyName: string,
    property: T | null | undefined
  ): T {
    if (property == null) {
      throw new Error(
        `PaymentProvider missing property ${propertyName}=${property} for ${this.id}`
      );
    }
    return property;
  }

  async isOffSession(): Promise<boolean> {
    const config = await this.getConfig();
    return !!config.offSessionPayments;
  }

  async getName(): Promise<string | null> {
    const config = await this.getConfig();
    this.assertConfig(config);
    return config.name;
  }

  public async initDatabaseConfiguration(
    type: PaymentProviderType
  ): Promise<void> {
    await this.prisma.settingPaymentProvider.upsert({
      where: {
        id: this.id,
      },
      create: {
        id: this.id,
        name: this.id,
        type,
      },
      update: {},
    });
    return;
  }

  async createRemoteInvoice(
    props: CreateRemoteInvoiceProps
  ): Promise<RemoteInvoiceResult | undefined> {
    return undefined;
  }

  async renderRemoteInvoice(
    props: RenderRemoteInvoiceProps
  ): Promise<RemoteInvoiceDocument | undefined> {
    return undefined;
  }

  async markRemoteInvoiceSent(props: RenderRemoteInvoiceProps): Promise<void> {
    return;
  }

  async deliversInvoiceItself(): Promise<boolean> {
    return true;
  }

  supportsAuthorization(): boolean {
    return false;
  }

  async createAuthorizationIntent(
    props: CreateAuthorizationIntentProps
  ): Promise<AuthorizationIntent> {
    throw new Error(
      `PaymentProvider ${this.id} cannot authorize a payment method`
    );
  }

  async checkAuthorizationStatus(
    props: CheckAuthorizationProps
  ): Promise<AuthorizationState | null> {
    return null;
  }

  async releaseAuthorization(props: ReleaseAuthorizationProps): Promise<void> {
    return;
  }

  async updatePaymentWithIntentState({
    intentState,
  }: UpdatePaymentWithIntentStateProps): Promise<Payment> {
    const payment = await this.prisma.payment.findUnique({
      where: { id: intentState.paymentID },
    });
    // TODO: should we overwrite already paid/canceled payments
    if (!payment)
      throw new Error(`Payment with ID ${intentState.paymentID} not found`);

    const updatedPayment = await this.prisma.payment.update({
      where: { id: payment.id },
      data: {
        state: intentState.state,
        paymentData: intentState.paymentData,
        intentData: payment.intentData,
        intentSecret: payment.intentSecret,
        intentID: payment.intentID,
        invoiceID: payment.invoiceID,
        paymentMethodID: payment.paymentMethodID,
      },
    });

    if (!updatedPayment) {
      throw new Error('Error while updating Payment');
    }

    // get invoice and subscription joins out of the payment
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: payment.invoiceID },
    });

    if (invoice && isSellableInvoice(invoice)) {
      await settleSellableInvoice(this.prisma, invoice.id, intentState.state);
      return updatedPayment;
    }

    if (!invoice || !invoice.subscriptionID) {
      throw new Error(`Invoice with ID ${payment.invoiceID} does not exist`);
    }

    const subscription = await this.prisma.subscription.findUnique({
      where: {
        id: invoice.subscriptionID,
      },
      include: {
        periods: true,
        deactivation: true,
      },
    });

    if (!subscription) {
      throw new Error(
        `Subscription with ID ${invoice.subscriptionID} does not exist`
      );
    }

    const invoicePeriod = subscription.periods.find(
      period => period.invoiceID === invoice.id
    );

    if (!invoicePeriod) {
      throw new Error(`Invoice with ID ${invoice.id} has no period!`);
    }

    // Mark invoice as paid
    if (intentState.state === PaymentState.paid) {
      await this.prisma.invoice.update({
        where: { id: invoice.id },
        data: {
          paidAt: new Date(),
          canceledAt: null,
        },
      });

      await this.prisma.subscription.update({
        where: { id: invoice.subscriptionID },
        data: {
          paidUntil: invoicePeriod.endsAt,
        },
      });

      if (
        subscription.deactivation?.reason ===
        SubscriptionDeactivationReason.invoiceNotPaid
      ) {
        await this.prisma.subscriptionDeactivation.deleteMany({
          where: { subscriptionID: invoice.subscriptionID },
        });
      }
    }

    if (intentState.state === PaymentState.chargeback) {
      await this.prisma.invoice.update({
        where: { id: invoice.id },
        data: {
          paidAt: null,
          canceledAt: new Date(),
        },
      });

      await this.prisma.subscription.update({
        where: { id: invoice.subscriptionID },
        data: {
          paidUntil: sub(invoicePeriod.startsAt, { days: 1 }),
        },
      });

      await this.prisma.subscriptionDeactivation.upsert({
        where: { subscriptionID: invoice.subscriptionID },
        create: {
          subscriptionID: invoice.subscriptionID,
          reason: SubscriptionDeactivationReason.chargeback,
          date: new Date(),
        },
        update: {
          reason: SubscriptionDeactivationReason.chargeback,
          date: new Date(),
        },
      });
    }

    // update payment provider
    if (intentState.customerID && payment.invoiceID) {
      await this.saveCustomer(subscription.userID, intentState.customerID);
    }

    return updatedPayment;
  }

  /**
   * adding or updating paymentProvider customer ID for user
   */
  async saveCustomer(userID: string, customerID: string) {
    const user = await this.prisma.user.findUnique({
      where: {
        id: userID,
      },
      include: {
        paymentProviderCustomers: true,
      },
    });

    if (!user) throw new Error(`User with ID ${userID} does not exist`);

    // The nightly poll reports the customer with every open invoice. An
    // unchanged id must neither touch the user nor flush every cached session.
    const stored = user.paymentProviderCustomers.filter(
      customer => customer.paymentProviderID === this.id
    );

    if (stored.length === 1 && stored[0].customerID === customerID) {
      return;
    }

    await this.prisma.user.update({
      where: {
        id: user.id,
      },
      data: {
        paymentProviderCustomers: {
          deleteMany: {
            paymentProviderID: this.id,
          },
          create: {
            paymentProviderID: this.id,
            customerID,
          },
        },
      },
    });
    await this.resets.reset(SESSION_CACHE_NAMESPACE);
  }

  protected timeConstantCompare(a: string, b: string): boolean {
    try {
      return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
    } catch {
      return false;
    }
  }
}

class PaymentProviderConfig {
  private readonly crypto = new SecretCrypto();
  private readonly ttl = 21600; // 6h

  constructor(
    private readonly prisma: PrismaClient,
    private readonly kv: NamespacedCache,
    private readonly id: string
  ) {}

  private async load(): Promise<SettingPaymentProvider | null> {
    await this.prisma.settingPaymentProvider.update({
      where: { id: this.id },
      data: { lastLoadedAt: new Date() },
    });
    const config = await this.prisma.settingPaymentProvider.findUnique({
      where: {
        id: this.id,
      },
    });

    if (!config) {
      return null;
    }

    let decryptedApiKey: string | null = null;
    if (config.apiKey) {
      try {
        decryptedApiKey = this.crypto.decrypt(config.apiKey);
      } catch (e) {
        console.error(e);
        throw new Error(
          `Failed to decrypt apiKey for Payment provider setting ${this.id}`
        );
      }
    }
    let decryptedWebhookEndpointSecret: string | null = null;
    if (config.webhookEndpointSecret) {
      try {
        decryptedWebhookEndpointSecret = this.crypto.decrypt(
          config.webhookEndpointSecret
        );
      } catch (e) {
        console.error(e);
        throw new Error(
          `Failed to decrypt webhookEndpointSecret for Payment provider setting ${this.id}`
        );
      }
    }

    return {
      ...config,
      apiKey: decryptedApiKey,
      webhookEndpointSecret: decryptedWebhookEndpointSecret,
    };
  }

  async getFromCache(): Promise<SettingPaymentProvider | null> {
    return this.kv.getOrLoadNs<SettingPaymentProvider | null>(
      `settings:paymentprovider`,
      `${this.id}`,
      () => this.load(),
      this.ttl
    );
  }

  async getConfig(): Promise<SettingPaymentProvider | null> {
    return await this.getFromCache();
  }
}
