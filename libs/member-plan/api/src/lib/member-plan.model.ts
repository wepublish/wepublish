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
import {
  CURSOR_ID_DESCRIPTION,
  PaginatedType,
  PAYMENT_PERIODICITY_VALUES,
  SortOrder,
  TAKE_DESCRIPTION,
} from '@wepublish/utils/api';
import { HasImage } from '@wepublish/image/api';
import { GraphQLRichText } from '@wepublish/richtext/api';
import { PaymentMethod } from '@wepublish/payment/api';
import { Currency, PaymentPeriodicity, ProductType } from '@prisma/client';
import { Page } from '@wepublish/page/api';
import type { RichtextJSONDocument } from '@wepublish/richtext';

export enum MemberPlanSort {
  CreatedAt = 'CreatedAt',
  ModifiedAt = 'ModifiedAt',
}

registerEnumType(MemberPlanSort, {
  name: 'MemberPlanSort',
});

registerEnumType(PaymentPeriodicity, {
  name: 'PaymentPeriodicity',
  valuesMap: PAYMENT_PERIODICITY_VALUES,
});

registerEnumType(Currency, {
  name: 'Currency',
});

registerEnumType(ProductType, {
  name: 'ProductType',
});

@ObjectType()
export class AvailablePaymentMethod {
  @Field(() => [String])
  paymentMethodIDs!: string[];

  @Field(() => [PaymentMethod])
  paymentMethods!: PaymentMethod[];

  @Field(() => [PaymentPeriodicity])
  paymentPeriodicities!: PaymentPeriodicity[];

  @Field({ description: 'true: only together with autoRenew.' })
  forceAutoRenewal!: boolean;
}

@InputType()
export class AvailablePaymentMethodInput extends OmitType(
  AvailablePaymentMethod,
  ['paymentMethods'] as const,
  InputType
) {}

@ObjectType()
export class PeriodicityPrice {
  @Field(() => PaymentPeriodicity)
  periodicity!: PaymentPeriodicity;

  @Field({ nullable: true })
  label?: string;

  @Field(() => Int, {
    nullable: true,
    description:
      'Lowest amount in cents for the whole period, not per month. The price, if amountTarget is not set.',
  })
  amountMin?: number;

  @Field(() => Int, {
    nullable: true,
    description:
      'Suggested amount in cents for the whole period, not per month.',
  })
  amountTarget?: number;

  @Field(() => Int, {
    nullable: true,
    description: 'Highest amount in cents for the whole period, not per month.',
  })
  amountMax?: number;

  @Field(() => Int, {
    nullable: true,
    description:
      "Printed issues one paid period of this periodicity is worth (print export). Empty: the medium's issues per year, pro rata.",
  })
  printIssues?: number | null;
}

@InputType()
export class PeriodicityPriceInput extends OmitType(
  PeriodicityPrice,
  [] as const,
  InputType
) {}

@ObjectType({
  implements: () => [HasImage],
})
export class MemberPlan extends HasImage {
  @Field()
  id!: string;

  @Field()
  createdAt!: Date;

  @Field()
  modifiedAt!: Date;

  @Field()
  name!: string;

  @Field({ description: 'false: not offered to readers.' })
  active!: boolean;

  @Field()
  slug!: string;

  @Field(() => GraphQLRichText, { nullable: true })
  description?: RichtextJSONDocument;

  @Field(() => GraphQLRichText, { nullable: true })
  shortDescription?: RichtextJSONDocument;

  @Field(() => [String], {
    nullable: true,
    description: 'Free words, not the ids of Tag.',
  })
  tags?: string[];

  @Field(() => Currency)
  currency!: Currency;

  @Field(() => [PeriodicityPrice])
  periodicityPricing!: PeriodicityPrice[];

  @Field(() => PaymentPeriodicity, {
    nullable: true,
    description:
      'Preselected; one of the availablePaymentMethods has to offer it.',
  })
  defaultPaymentPeriodicity?: PaymentPeriodicity;

  @Field(() => Int, {
    nullable: true,
    description:
      'How many subscriptions to it one user can have, past ones included. Empty or 0: no limit.',
  })
  maxCount?: number;

  @Field()
  extendable!: boolean;

  @Field(() => [AvailablePaymentMethod])
  availablePaymentMethods!: AvailablePaymentMethod[];

  @Field(() => ProductType)
  productType!: ProductType;

  @Field({
    nullable: true,
    description:
      'Text or link that subscribers see while their subscription is active.',
  })
  externalReward?: string;

  @Field({
    nullable: true,
    description:
      'Renewals and new payments are switched to this payment method.',
  })
  migrateToTargetPaymentMethodID?: string;
  @Field(() => PaymentMethod, { nullable: true })
  migrateToTargetPaymentMethod?: PaymentMethod;

  @Field({ nullable: true })
  successPageId?: string;
  @Field(() => Page, { nullable: true })
  successPage?: Page;

  @Field({ nullable: true })
  failPageId?: string;
  @Field(() => Page, { nullable: true })
  failPage?: Page;

  @Field({ nullable: true })
  confirmationPageId?: string;
  @Field(() => Page, { nullable: true })
  confirmationPage?: Page;
}

@ObjectType()
export class PaginatedMemberPlans extends PaginatedType(MemberPlan) {}

@InputType()
export class MemberPlanFilter {
  @Field({
    nullable: true,
    description: 'The exact, full name, case-sensitive.',
  })
  name?: string;

  @Field({ nullable: true })
  active?: boolean;

  @Field(() => [String], {
    nullable: true,
    description: 'Exact words; matches plans with any of them.',
  })
  tags?: string[];

  @Field(() => ProductType, { nullable: true })
  productType?: ProductType;
}

@ArgsType()
export class CreateMemberPlanInput extends PickType(
  MemberPlan,
  [
    'name',
    'slug',
    'imageID',
    'description',
    'shortDescription',
    'tags',
    'active',
    'defaultPaymentPeriodicity',
    'currency',
    'extendable',
    'productType',
    'externalReward',
    'maxCount',
    'migrateToTargetPaymentMethodID',
    'successPageId',
    'failPageId',
    'confirmationPageId',
  ] as const,
  ArgsType
) {
  @Field(() => [AvailablePaymentMethodInput], {
    description: 'On updateMemberPlan this replaces the whole list.',
  })
  availablePaymentMethods!: AvailablePaymentMethodInput[];

  @Field(() => [PeriodicityPriceInput], {
    nullable: true,
    description: 'On updateMemberPlan this replaces the whole list.',
  })
  periodicityPricing?: PeriodicityPriceInput[];
}

@ArgsType()
export class UpdateMemberPlanInput extends PartialType(
  CreateMemberPlanInput,
  ArgsType
) {
  @Field()
  id!: string;
}

@ArgsType()
export class MemberPlanListArgs {
  @Field(type => MemberPlanFilter, { nullable: true })
  filter?: MemberPlanFilter;

  @Field(type => MemberPlanSort, {
    nullable: true,
    defaultValue: MemberPlanSort.ModifiedAt,
  })
  sort?: MemberPlanSort;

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
