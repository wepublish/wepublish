import {
  ArgsType,
  Field,
  InputType,
  Int,
  ObjectType,
  OmitType,
  PartialType,
  PickType,
  registerEnumType,
} from '@nestjs/graphql';
import { Currency } from '@prisma/client';
import {
  CURSOR_ID_DESCRIPTION,
  DateFilter,
  PaginatedType,
  SortOrder,
  TAKE_DESCRIPTION,
} from '@wepublish/utils/api';
import { User } from '@wepublish/user/api';
import { SellableKind } from '@wepublish/payment/api';
import { HasOptionalSubscription } from '../subscription/has-subscription/has-subscription.model';

export enum InvoiceSort {
  CreatedAt = 'CreatedAt',
  ModifiedAt = 'ModifiedAt',
  PaidAt = 'PaidAt',
}

registerEnumType(Currency, {
  name: 'Currency',
});

registerEnumType(InvoiceSort, {
  name: 'InvoiceSort',
  valuesMap: {
    PaidAt: {
      description:
        'Unpaid ones come first when descending, last when ascending.',
    },
  },
});

@ObjectType()
export class InvoiceItem {
  @Field()
  id!: string;
  @Field()
  createdAt!: Date;
  @Field()
  modifiedAt!: Date;

  @Field()
  name!: string;
  @Field(() => String, { nullable: true })
  description?: string;

  @Field(() => Int)
  quantity!: number;
  @Field(() => Int, { description: 'Cents for one piece.' })
  amount!: number;
  @Field(() => Int, { description: 'Cents: amount times quantity.' })
  total!: number;

  @Field(() => String, { nullable: true })
  goodieId?: string;
}

@InputType()
export class InvoiceItemInput extends PickType(
  InvoiceItem,
  ['name', 'description', 'quantity', 'amount'] as const,
  InputType
) {}

@ObjectType({
  implements: () => [HasOptionalSubscription],
})
export class Invoice extends HasOptionalSubscription {
  @Field()
  id!: string;
  @Field(() => Date)
  createdAt!: Date;
  @Field(() => Date)
  modifiedAt!: Date;

  @Field({
    nullable: true,
    description:
      'The buyer of something without a subscription, e.g. a gift code. Otherwise null: see subscription.userID.',
  })
  userID?: string;

  @Field(() => SellableKind, {
    nullable: true,
    description:
      'Only set if it is not for a subscription but, for example, for a gift code.',
  })
  sellableKind?: SellableKind;

  @Field({ nullable: true })
  manuallySetAsPaidByUserId?: string;
  @Field(() => User, { nullable: true })
  manuallySetAsPaidByUser?: User;
  @Field(() => String, {
    nullable: true,
    description:
      'Set when an API key marked the invoice as paid on behalf of `manuallySetAsPaidByUser`.',
  })
  manuallySetAsPaidByApiTokenId?: string | null;

  @Field(() => Date, { nullable: true, description: 'null: not paid.' })
  paidAt?: Date;
  @Field(() => Date, {
    description: 'Normally the start of the period it is for.',
  })
  dueAt!: Date;
  @Field(() => Date, {
    description:
      'If it is still unpaid then, the nightly job ends the subscription.',
  })
  scheduledDeactivationAt!: Date;
  @Field(() => Date, {
    nullable: true,
    description:
      'null: not cancelled. A chargeback sets this and empties paidAt.',
  })
  canceledAt?: Date;

  @Field()
  mail!: string;
  @Field(() => String, { nullable: true })
  description?: string;

  @Field(() => Currency)
  currency!: Currency;
  @Field(() => [InvoiceItem])
  items!: InvoiceItem[];
  @Field(() => Int, { description: 'In cents.' })
  total!: number;
}

@ObjectType()
export class InvoiceConnection extends PaginatedType(Invoice) {}

@ArgsType()
export class CreateInvoiceInput extends PickType(
  Invoice,
  [
    'mail',
    'description',
    'manuallySetAsPaidByUserId',
    'subscriptionID',
    'currency',
    'dueAt',
    'scheduledDeactivationAt',
  ] as const,
  ArgsType
) {
  @Field(() => [InvoiceItemInput], {
    description: 'On updateInvoice this replaces all items.',
  })
  items!: InvoiceItemInput[];
}

@ArgsType()
export class ImportInvoiceInput extends OmitType(
  CreateInvoiceInput,
  [] as const,
  ArgsType
) {}

@ArgsType()
export class UpdateInvoiceInput extends PartialType(
  CreateInvoiceInput,
  ArgsType
) {
  @Field()
  id!: string;
}

@InputType()
export class InvoiceFilter {
  @Field({
    nullable: true,
    description: 'Part of the address, case-insensitive.',
  })
  mail?: string;
  @Field(() => DateFilter, {
    nullable: true,
    description: 'For unpaid invoices use comparison Equal with date null.',
  })
  paidAt?: DateFilter;
  @Field(() => DateFilter, {
    nullable: true,
    description:
      'To leave out cancelled invoices use comparison Equal with date null.',
  })
  canceledAt?: DateFilter;
  @Field({
    nullable: true,
    description: 'The owner of the subscription or the buyer.',
  })
  userID?: string;
  @Field({ nullable: true })
  subscriptionID?: string;
  @Field({ nullable: true })
  discountCodeId?: string;
}

@ArgsType()
export class InvoiceListArgs {
  @Field(() => InvoiceFilter, { nullable: true })
  filter?: InvoiceFilter;

  @Field(type => InvoiceSort, {
    nullable: true,
    defaultValue: InvoiceSort.ModifiedAt,
  })
  sort?: InvoiceSort;

  @Field(type => SortOrder, {
    nullable: true,
    defaultValue: SortOrder.Ascending,
    description:
      'Ascending by default: those unchanged for longest come first.',
  })
  order?: SortOrder;

  @Field(type => Int, {
    nullable: true,
    defaultValue: 10,
    description: TAKE_DESCRIPTION,
  })
  take?: number;

  @Field(type => Int, { nullable: true, defaultValue: 0 })
  skip?: number;

  @Field({ nullable: true, description: CURSOR_ID_DESCRIPTION })
  cursorId?: string;
}
