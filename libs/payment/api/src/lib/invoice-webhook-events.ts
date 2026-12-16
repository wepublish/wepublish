import { PrismaClient } from '@prisma/client';
import {
  Webhook,
  WebhookContext,
  WebhookEventData,
} from '@wepublish/webhook/api';

type Maybe<Value> = Value | null | undefined;

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyArgs = any[];
type AnyResult = any;
/* eslint-enable @typescript-eslint/no-explicit-any */

type PaidInvoice = {
  paid: WebhookEventData<'invoice.paid'>;
  activated: WebhookEventData<'subscription.activated'> | null;
  renewed: WebhookEventData<'subscription.renewed'> | null;
};

/**
 * What a paid invoice stands for, or null when the invoice is not paid (the
 * methods that carry the decorator also run for open and charged-back
 * invoices).
 */
const readPaidInvoice = async (
  prisma: PrismaClient,
  invoiceId: Maybe<string>
): Promise<PaidInvoice | null> => {
  if (!invoiceId) {
    return null;
  }

  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    select: {
      id: true,
      paidAt: true,
      canceledAt: true,
      userID: true,
      subscription: {
        select: {
          id: true,
          userID: true,
          memberPlanID: true,
          paidUntil: true,
          importedAt: true,
        },
      },
      subscriptionPeriods: {
        select: { startsAt: true },
        orderBy: { startsAt: 'asc' },
        take: 1,
      },
    },
  });

  if (!invoice?.paidAt || invoice.canceledAt) {
    return null;
  }

  const { subscription } = invoice;
  const [period] = invoice.subscriptionPeriods;
  const paidAt = invoice.paidAt.toISOString();
  const paid = {
    invoiceId,
    subscriptionId: subscription?.id ?? null,
    userId: invoice.userID ?? subscription?.userID ?? null,
    paidAt,
  };

  if (!subscription || !period) {
    return { paid, activated: null, renewed: null };
  }

  const facts = {
    subscriptionId: subscription.id,
    userId: subscription.userID,
    memberPlanId: subscription.memberPlanID,
    invoiceId,
    paidUntil: subscription.paidUntil?.toISOString() ?? null,
  };

  // The same test the renewal mail uses for "first period". An imported
  // subscription was active before it came here, so its first payment here
  // renews it.
  const earlierPeriods = await prisma.subscriptionPeriod.count({
    where: {
      subscriptionId: subscription.id,
      startsAt: { lt: period.startsAt },
    },
  });

  return earlierPeriods === 0 && !subscription.importedAt ?
      { paid, activated: { ...facts, activatedAt: paidAt }, renewed: null }
    : { paid, activated: null, renewed: { ...facts, renewedAt: paidAt } };
};

/**
 * `invoice.paid`, and for a subscription invoice `subscription.activated`
 * (its first period) or `subscription.renewed` (every later one). Put it on
 * every method that marks an invoice as paid or announces that it is.
 *
 * The invoice is read after the method, so a method that leaves it open
 * reports nothing, and each event carries a key: several decorated methods
 * that run for the same payment report it once.
 */
export const InvoicePaidWebhooks = <Args extends unknown[] = AnyArgs>(
  invoiceIdOf: (context: WebhookContext<Args, AnyResult>) => Maybe<string>
) => {
  const read = (context: WebhookContext<Args, AnyResult>) =>
    readPaidInvoice(context.prisma, invoiceIdOf(context));

  const events = [
    Webhook<'invoice.paid', Args>('invoice.paid', {
      after: async context => (await read(context))?.paid,
      dedupeKey: data => `invoice.paid:${data.invoiceId}`,
    }),
    Webhook<'subscription.activated', Args>('subscription.activated', {
      after: async context => (await read(context))?.activated,
      dedupeKey: data => `subscription.activated:${data.subscriptionId}`,
    }),
    Webhook<'subscription.renewed', Args>('subscription.renewed', {
      after: async context => (await read(context))?.renewed,
      dedupeKey: data => `subscription.renewed:${data.invoiceId}`,
    }),
  ];

  return (
    target: object,
    propertyKey: string | symbol,
    descriptor: TypedPropertyDescriptor<
      (...args: Args) => Promise<AnyResult>
    >
  ) => {
    for (const event of events) {
      event(target, propertyKey, descriptor);
    }
  };
};
