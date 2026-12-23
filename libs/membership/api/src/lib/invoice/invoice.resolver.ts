import {
  Args,
  Mutation,
  Parent,
  ResolveField,
  Resolver,
  Query,
  Int,
} from '@nestjs/graphql';
import {
  CreateInvoiceInput,
  Invoice,
  InvoiceConnection,
  InvoiceItem,
  InvoiceListArgs,
  UpdateInvoiceInput,
} from './invoice.model';
import {
  Invoice as PInvoice,
  InvoiceItem as PInvoiceItem,
} from '@prisma/client';
import { Permissions } from '@wepublish/permissions/api';
import {
  CanCreateInvoice,
  CanDeleteInvoice,
  CanGetInvoice,
  CanGetInvoices,
} from '@wepublish/permissions';
import { InvoiceService } from './invoice.service';
import { InvoiceDataloader } from './invoice.dataloader';
import { NotFoundException } from '@nestjs/common';
import { InvoiceItemDataloader } from './invoice-items.dataloader';
import { InvoicePaymentsDataloader } from './invoice-payments.dataloader';
import { Payment } from '@wepublish/payment/api';
import {
  Authenticated,
  CurrentUser,
  actorOf,
  requireSessionUser,
  AuthSession,
} from '@wepublish/authentication/api';
import { User, UserDataloaderService } from '@wepublish/user/api';

@Resolver(() => Invoice)
export class InvoiceResolver {
  constructor(
    private service: InvoiceService,
    private dataloader: InvoiceDataloader,
    private itemDataloader: InvoiceItemDataloader,
    private userDataloader: UserDataloaderService,
    private paymentsDataloader: InvoicePaymentsDataloader
  ) {}

  @Permissions(CanGetInvoice)
  @Query(() => Invoice, {
    description: `Returns a invoice by id.`,
  })
  async invoice(@Args('id') id: string) {
    const invoice = await this.dataloader.load(id);

    if (!invoice) {
      throw new NotFoundException(`Invoice with id ${id} was not found.`);
    }

    return invoice;
  }

  @Permissions(CanGetInvoices)
  @Query(() => InvoiceConnection, {
    description: `Returns a paginated list of invoices based on the filters given.`,
  })
  async invoices(@Args() input: InvoiceListArgs) {
    return this.service.getInvoices(input);
  }

  @Query(() => [Invoice], {
    description: 'Get all invoices for the authenticated user',
  })
  @Authenticated()
  async userInvoices(@CurrentUser() session: AuthSession) {
    return this.service.getUserInvoices(requireSessionUser(session).id);
  }

  @Query(() => Invoice, {
    description:
      'Check the status of an invoice and update with information from the payment provider',
  })
  @Authenticated()
  async checkInvoiceStatus(
    @Args('id') id: string,
    @CurrentUser() session: AuthSession
  ) {
    return this.service.checkInvoiceStatus(id, requireSessionUser(session).id);
  }

  @Permissions(CanCreateInvoice)
  @Mutation(returns => Invoice, {
    description: `Creates an invoice record only: no billing period, no mail, nothing at the payment provider. markInvoiceAsPaid refuses it, since paying it would extend nothing. To bill a subscription for its next period use renewSubscription.`,
  })
  public createInvoice(@Args() input: CreateInvoiceInput) {
    return this.service.createInvoice(input);
  }

  @Permissions(CanCreateInvoice)
  @Mutation(returns => Invoice, {
    description: `Updates an existing invoice.`,
  })
  public updateInvoice(@Args() input: UpdateInvoiceInput) {
    return this.service.updateInvoice(input);
  }

  @Permissions(CanDeleteInvoice)
  @Mutation(returns => Invoice, {
    description: `Deletes an existing invoice with its payments, billing period and items. A paid invoice is billing history and is only deleted with cascade: true, as the reset of a bulk import needs it; its subscription is then paid until the end of the last paid period left.`,
  })
  public deleteInvoice(
    @Args('id') id: string,
    @Args('cascade', {
      nullable: true,
      description:
        'Also delete a paid invoice; only for resetting a bulk import. Left out: false.',
    })
    cascade?: boolean
  ) {
    return this.service.deleteInvoice(id, cascade ?? false);
  }

  @Permissions(CanCreateInvoice)
  @Mutation(returns => Invoice, {
    description: `Marks an invoice as paid, by hand. The subscription is extended by the period of the invoice. The reader gets a mail unless sendMail is false.`,
  })
  public markInvoiceAsPaid(
    @Args('id') id: string,
    @CurrentUser() session: AuthSession,
    @Args('sendMail', { type: () => Boolean, defaultValue: true })
    sendMail: boolean
  ) {
    return this.service.markInvoiceAsPaid(id, actorOf(session), sendMail);
  }

  @ResolveField(() => [InvoiceItem])
  async items(@Parent() invoice: PInvoice & { items?: PInvoiceItem[] }) {
    return invoice.items ?? (await this.itemDataloader.load(invoice.id)) ?? [];
  }

  @ResolveField(() => Int)
  async total(@Parent() invoice: PInvoice & { items?: PInvoiceItem[] }) {
    const items = await this.items(invoice);

    return items.reduce((total, item) => {
      return total + item.quantity * item.amount;
    }, 0);
  }

  @ResolveField(() => User, { nullable: true })
  async manuallySetAsPaidByUser(@Parent() invoice: PInvoice) {
    return invoice.manuallySetAsPaidByUserId ?
        this.userDataloader.load(invoice.manuallySetAsPaidByUserId)
      : null;
  }

  @Permissions(CanGetInvoice)
  @ResolveField(() => [Payment], {
    description: `The payments made or attempted for this invoice, oldest first. Invoices imported from another system have none.`,
  })
  async payments(@Parent() invoice: PInvoice) {
    return (await this.paymentsDataloader.load(invoice.id)) ?? [];
  }
}

@Resolver(() => InvoiceItem)
export class InvoiceItemResolver {
  @ResolveField(() => Int)
  total(@Parent() invoiceItem: PInvoiceItem): number {
    return invoiceItem.amount * invoiceItem.quantity;
  }
}
