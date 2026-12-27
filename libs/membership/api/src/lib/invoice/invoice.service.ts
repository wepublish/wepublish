import {
  BadRequestException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { SessionActor } from '@wepublish/authentication/api';
import { PaymentState, Prisma, PrismaClient } from '@prisma/client';
import {
  getMaxTake,
  graphQLSortOrderToPrisma,
  mapDateFilterToPrisma,
  PrimeDataLoader,
  SortOrder,
} from '@wepublish/utils/api';
import { InvoiceDataloader } from './invoice.dataloader';
import {
  CreateInvoiceInput,
  InvoiceFilter,
  InvoiceListArgs,
  InvoiceSort,
  UpdateInvoiceInput,
} from './invoice.model';
import {
  InvoicePaidNotifier,
  isSellableInvoice,
  PAYMENT_METHOD_CONFIG,
  PaymentMethodConfig,
  settleSellableInvoice,
} from '@wepublish/payment/api';

@Injectable()
export class InvoiceService {
  private logger = new Logger('InvoiceService');

  constructor(
    private prisma: PrismaClient,
    @Inject(PAYMENT_METHOD_CONFIG)
    private paymentMethodConfig: PaymentMethodConfig,
    private invoicePaidNotifier: InvoicePaidNotifier
  ) {}

  @PrimeDataLoader(InvoiceDataloader)
  async getInvoices({
    filter,
    sort = InvoiceSort.CreatedAt,
    order = SortOrder.Descending,
    cursorId,
    skip = 0,
    take = 10,
  }: InvoiceListArgs) {
    const where = createInvoiceFilter(filter ?? {});
    const orderBy = createInvoiceOrder(sort, order);

    const [totalCount, invoices] = await Promise.all([
      this.prisma.invoice.count({
        where,
        orderBy,
      }),
      this.prisma.invoice.findMany({
        where,
        skip,
        take: getMaxTake(take) + 1,
        orderBy,
        cursor: cursorId ? { id: cursorId } : undefined,
      }),
    ]);

    const nodes = invoices.slice(0, getMaxTake(take));
    const firstInvoice = nodes[0];
    const lastInvoice = nodes[nodes.length - 1];

    const hasPreviousPage = Boolean(skip);
    const hasNextPage = invoices.length > nodes.length;

    return {
      nodes,
      totalCount,
      pageInfo: {
        hasPreviousPage,
        hasNextPage,
        startCursor: firstInvoice?.id,
        endCursor: lastInvoice?.id,
      },
    };
  }

  @PrimeDataLoader(InvoiceDataloader)
  async updateInvoice({ id, items, ...input }: UpdateInvoiceInput) {
    if ((items || input.subscriptionID) && (await this.sellsProducts(id))) {
      throw new BadRequestException(
        items ?
          'The items of invoices that sell products cannot be changed.'
        : 'Invoices that sell products cannot be linked to a subscription.'
      );
    }

    return this.prisma.invoice.update({
      where: { id },
      data: {
        ...input,
        items:
          items ?
            {
              deleteMany: {
                invoiceId: {
                  equals: id,
                },
              },
              createMany: {
                data: items,
              },
            }
          : undefined,
      },
      include: {
        items: true,
      },
    });
  }

  @PrimeDataLoader(InvoiceDataloader)
  async createInvoice({ items, ...input }: CreateInvoiceInput) {
    return this.prisma.invoice.create({
      data: {
        ...input,
        items: {
          create: items,
        },
      },
      include: {
        items: true,
      },
    });
  }

  async deleteInvoice(id: string, cascade = false) {
    if (await this.sellsProducts(id)) {
      throw new BadRequestException(
        'Invoices that sell products cannot be deleted. Cancel them instead.'
      );
    }

    const existing = await this.prisma.invoice.findUnique({
      where: { id },
      select: { paidAt: true, subscriptionID: true },
    });

    if (!cascade && existing?.paidAt) {
      throw new BadRequestException(
        'A paid invoice is billing history. Pass cascade: true to delete it together with its billing period.'
      );
    }

    return this.prisma.$transaction(async tx => {
      await tx.payment.deleteMany({ where: { invoiceID: id } });
      await tx.subscriptionPeriod.deleteMany({ where: { invoiceID: id } });
      await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
      const invoice = await tx.invoice.delete({ where: { id } });

      if (existing?.paidAt && existing.subscriptionID) {
        const lastPaid = await tx.subscriptionPeriod.findFirst({
          where: {
            subscriptionId: existing.subscriptionID,
            invoice: { paidAt: { not: null } },
          },
          orderBy: { endsAt: 'desc' },
          select: { endsAt: true },
        });

        await tx.subscription.update({
          where: { id: existing.subscriptionID },
          data: { paidUntil: lastPaid?.endsAt ?? null },
        });
      }

      return invoice;
    });
  }

  private async sellsProducts(invoiceId: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      select: { sellableKind: true },
    });

    return invoice?.sellableKind != null;
  }

  @PrimeDataLoader(InvoiceDataloader)
  async markInvoiceAsPaid(id: string, actor: SessionActor, sendMail = true) {
    const invoice = await this.prisma.invoice.findUnique({
      where: {
        id,
      },
      include: {
        subscriptionPeriods: true,
      },
    });

    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }

    if (!invoice.subscriptionID) {
      if (!isSellableInvoice(invoice)) {
        throw new BadRequestException(
          `Invoice ${id} belongs to no subscription and sells nothing, so marking it as paid would pay for nothing. Bill a subscription with renewSubscription; delete this invoice with deleteInvoice if it was made by mistake.`
        );
      }

      if (invoice.canceledAt) {
        throw new BadRequestException(
          'Canceled invoices cannot be marked as paid.'
        );
      }

      await settleSellableInvoice(this.prisma, id, PaymentState.paid, {
        manuallySetAsPaidByUserId: actor.userId,
        manuallySetAsPaidByApiTokenId: actor.apiTokenId,
      });
      await this.invoicePaidNotifier.notify(id);

      return this.prisma.invoice.findUnique({
        where: { id },
        include: { items: true },
      });
    }

    if (!invoice.subscriptionPeriods.length) {
      throw new BadRequestException(
        `Invoice ${id} has no billing period of its subscription, so marking it as paid would extend nothing. Invoices made with createInvoice have none: bill a subscription with renewSubscription; delete this invoice with deleteInvoice if it was made by mistake.`
      );
    }

    await this.prisma.subscription.update({
      where: { id: invoice.subscriptionID },
      data: {
        confirmed: true,
      },
    });

    // Should not happen since an invoice is limited to one subscription
    if (invoice.subscriptionPeriods.length !== 1) {
      throw new InternalServerErrorException(
        'Not one period is linked to the invoice'
      );
    }

    if (!invoice.subscriptionID) {
      throw new InternalServerErrorException('Invoice has no subscriptionID');
    }

    await this.prisma.subscription.update({
      where: {
        id: invoice.subscriptionID,
      },
      data: {
        paidUntil: invoice.subscriptionPeriods[0].endsAt,
      },
    });

    const invoiceMarkedAsPaid = await this.prisma.invoice.update({
      where: { id },
      data: {
        manuallySetAsPaidByUserId: actor.userId,
        manuallySetAsPaidByApiTokenId: actor.apiTokenId,
        paidAt: new Date(),
        ...(sendMail ? {} : { suppressRenewalSuccessMail: true }),
      },
      include: {
        items: true,
      },
    });

    if (sendMail) {
      await this.invoicePaidNotifier.notify(id);
    }

    return invoiceMarkedAsPaid;
  }

  @PrimeDataLoader(InvoiceDataloader)
  async getUserInvoices(userId: string) {
    return this.prisma.invoice.findMany({
      where: createUserFilter({ userID: userId }),
      include: {
        items: true,
      },
    });
  }

  @PrimeDataLoader(InvoiceDataloader)
  async checkInvoiceStatus(id: string, userId: string) {
    const { paymentProviders } = this.paymentMethodConfig;

    const invoice = await this.prisma.invoice.findUnique({
      where: {
        id,
      },
      include: {
        subscription: true,
      },
    });

    const ownerId =
      invoice?.subscription ? invoice.subscription.userID : invoice?.userID;

    if (!invoice || !ownerId || ownerId !== userId) {
      throw new NotFoundException(`Invoice with id ${id} was not found`);
    }

    const payments = await this.prisma.payment.findMany({
      where: {
        invoiceID: invoice.id,
      },
    });

    const paymentMethods = await this.prisma.paymentMethod.findMany({
      where: {
        active: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    for (const payment of payments) {
      if (!payment.intentID) {
        continue;
      }

      const paymentMethod = paymentMethods.find(
        pm => pm.id === payment.paymentMethodID
      );

      if (!paymentMethod) {
        continue; // TODO: what happens if we don't find a paymentMethod
      }

      const paymentProvider = paymentProviders.find(
        pp => pp.id === paymentMethod.paymentProviderID
      );

      if (!paymentProvider) {
        continue; // TODO: what happens if we don't find a paymentProvider
      }

      // One payment the provider cannot answer for (e.g. an abandoned
      // checkout) must not keep the others from being checked, nor the
      // listeners from hearing that the invoice is paid.
      try {
        const intentState = await paymentProvider.checkIntentStatus({
          intentID: payment.intentID,
          paymentID: payment.id,
        });

        if (!intentState) {
          continue;
        }

        await paymentProvider.updatePaymentWithIntentState({
          intentState,
        });
      } catch (error) {
        this.logger.error(
          `Checking payment ${payment.id} of invoice ${id} failed: ${(error as Error).message}`
        );
      }
    }

    await this.invoicePaidNotifier.notify(id);

    // FIXME: We need to implement a way to wait for all the database
    //  event hooks to finish before we return data. Will be solved in WPC-498
    await new Promise(resolve => setTimeout(resolve, 100));

    return this.prisma.invoice.findUnique({
      where: {
        id,
      },
      include: {
        items: true,
      },
    });
  }
}

export const createInvoiceOrder = (
  field: InvoiceSort,
  sortOrder: SortOrder
): Prisma.InvoiceFindManyArgs['orderBy'] => {
  switch (field) {
    case InvoiceSort.CreatedAt:
      return [
        { createdAt: graphQLSortOrderToPrisma(sortOrder) },
        { id: graphQLSortOrderToPrisma(sortOrder) },
      ];

    case InvoiceSort.ModifiedAt:
      return [
        { modifiedAt: graphQLSortOrderToPrisma(sortOrder) },
        { id: graphQLSortOrderToPrisma(sortOrder) },
      ];

    case InvoiceSort.PaidAt:
      return [
        { paidAt: graphQLSortOrderToPrisma(sortOrder) },
        { id: graphQLSortOrderToPrisma(sortOrder) },
      ];
  }
};

const createUserFilter = (
  filter: Partial<InvoiceFilter>
): Prisma.InvoiceWhereInput => {
  if (filter?.userID) {
    return {
      OR: [
        {
          subscription: {
            userID: filter.userID,
          },
        },
        {
          userID: filter.userID,
        },
      ],
    };
  }

  return {};
};

const createMailFilter = (
  filter: Partial<InvoiceFilter>
): Prisma.InvoiceWhereInput => {
  if (filter?.mail) {
    return {
      mail: {
        contains: filter.mail,
        mode: 'insensitive',
      },
    };
  }

  return {};
};

const createPaidAtFilter = (
  filter: Partial<InvoiceFilter>
): Prisma.InvoiceWhereInput => {
  if (filter?.paidAt) {
    const { comparison, date } = filter.paidAt;
    const mappedComparison = mapDateFilterToPrisma(comparison);

    return {
      paidAt: {
        [mappedComparison]: date,
      },
    };
  }

  return {};
};

const createCancelledAtFilter = (
  filter: Partial<InvoiceFilter>
): Prisma.InvoiceWhereInput => {
  if (filter?.canceledAt) {
    const { comparison, date } = filter.canceledAt;
    const mappedComparison = mapDateFilterToPrisma(comparison);

    return {
      canceledAt: {
        [mappedComparison]: date,
      },
    };
  }

  return {};
};

const createSubscriptionFilter = (
  filter: Partial<InvoiceFilter>
): Prisma.InvoiceWhereInput => {
  if (filter?.subscriptionID) {
    return {
      subscriptionID: filter.subscriptionID,
    };
  }

  return {};
};

const createDiscountCodeFilter = (
  filter: Partial<InvoiceFilter>
): Prisma.InvoiceWhereInput => {
  if (filter?.discountCodeId) {
    return {
      items: {
        some: {
          discountCodeId: filter.discountCodeId,
        },
      },
    };
  }

  return {};
};

export const createInvoiceFilter = (
  filter: Partial<InvoiceFilter>
): Prisma.InvoiceWhereInput => ({
  AND: [
    createUserFilter(filter),
    createMailFilter(filter),
    createPaidAtFilter(filter),
    createCancelledAtFilter(filter),
    createSubscriptionFilter(filter),
    createDiscountCodeFilter(filter),
  ],
});
