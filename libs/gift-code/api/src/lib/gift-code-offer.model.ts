import {
  ArgsType,
  Field,
  InputType,
  Int,
  ObjectType,
  PartialType,
  PickType,
  registerEnumType,
} from '@nestjs/graphql';
import { PaymentPeriodicity } from '@prisma/client';
import { HasImage } from '@wepublish/image/api';
import { HasMemberPlanLc } from '@wepublish/member-plan/api';
import type { RichtextJSONDocument } from '@wepublish/richtext';
import { GraphQLRichText } from '@wepublish/richtext/api';
import { PaginatedType, SortOrder } from '@wepublish/utils/api';

@ObjectType({
  implements: () => [HasImage, HasMemberPlanLc],
})
export class GiftCodeOffer extends HasImage {
  @Field()
  id!: string;

  @Field(() => Date)
  createdAt!: Date;

  @Field(() => Date)
  modifiedAt!: Date;

  @Field()
  name!: string;

  @Field(() => GraphQLRichText, { nullable: true })
  description?: RichtextJSONDocument;

  @Field()
  active!: boolean;

  @Field()
  memberPlanId!: string;

  @Field(() => PaymentPeriodicity)
  periodicity!: PaymentPeriodicity;

  @Field(() => Int, {
    nullable: true,
    description:
      'Months a code can be redeemed after it is issued, at least 1. Null, codes never expire.',
  })
  redemptionWindowMonths?: number | null;

  @Field(() => Int, {
    description:
      'What the buyer pays, in cents of the member plan currency. The redeemed subscription keeps the plan price.',
  })
  price!: number;

  @Field()
  allowDiscountCodes!: boolean;

  @Field({
    description:
      'Whether subscriptions started with codes of this offer renew automatically.',
  })
  autoRenew!: boolean;

  @Field(() => String, { nullable: true })
  renewalPaymentMethodId?: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'Mail template sent to the buyer once the code is issued. None, no mail.',
  })
  purchaseMailTemplateId?: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'Mail template sent to the reader who redeemed a code. None, no mail.',
  })
  redemptionMailTemplateId?: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'Mail template sent to the buyer at the order, before any payment. None, no mail.',
  })
  orderMailTemplateId?: string | null;

  @Field({
    description:
      'Whether codes are issued and mailed at the order instead of once paid.',
  })
  issueBeforePayment!: boolean;

  @Field({
    description: 'Whether codes can be redeemed before the purchase is paid.',
  })
  redeemBeforePayment!: boolean;

  @Field(() => String, {
    nullable: true,
    description: 'Page the buyer lands on after paying. None, the profile.',
  })
  successPageId?: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'Page the buyer lands on when the payment failed. None, the profile.',
  })
  failPageId?: string | null;
}

@InputType()
export class GiftCodeOfferFilter {
  @Field({ nullable: true })
  memberPlanId?: string;

  @Field({ nullable: true })
  active?: boolean;

  @Field({
    nullable: true,
    description:
      'Lists offers whose name contains this text, case-insensitive.',
  })
  name?: string;
}

export enum GiftCodeOfferSort {
  CreatedAt = 'CreatedAt',
  ModifiedAt = 'ModifiedAt',
  Name = 'Name',
}

registerEnumType(GiftCodeOfferSort, {
  name: 'GiftCodeOfferSort',
});

@ObjectType()
export class PaginatedGiftCodeOffers extends PaginatedType(GiftCodeOffer) {}

@ArgsType()
export class GiftCodeOfferListArgs {
  @Field(() => String, { nullable: true, description: 'Cursor for pagination' })
  cursorId?: string;

  @Field(() => Int, {
    defaultValue: 10,
    description: 'Number of items to fetch',
  })
  take?: number;

  @Field(() => Int, { defaultValue: 0, description: 'Number of items to skip' })
  skip?: number;

  @Field(() => GiftCodeOfferFilter, {
    nullable: true,
    description: 'Filter for gift code offers',
  })
  filter?: GiftCodeOfferFilter;

  @Field(() => GiftCodeOfferSort, {
    defaultValue: GiftCodeOfferSort.ModifiedAt,
    description: 'Field to sort by',
  })
  sort?: GiftCodeOfferSort;

  @Field(() => SortOrder, {
    defaultValue: SortOrder.Descending,
    description: 'Sort order',
    nullable: true,
  })
  order?: SortOrder;
}

@ArgsType()
export class CreateGiftCodeOfferInput extends PickType(
  GiftCodeOffer,
  [
    'name',
    'description',
    'active',
    'imageID',
    'memberPlanId',
    'periodicity',
    'redemptionWindowMonths',
    'price',
    'purchaseMailTemplateId',
    'redemptionMailTemplateId',
    'orderMailTemplateId',
    'successPageId',
    'failPageId',
  ] as const,
  ArgsType
) {
  @Field(() => [String], {
    description:
      'Payment methods buyers can pay with: at least one, each active and able to take one-off payments. On update, replaces the whole list.',
  })
  paymentMethodIds!: string[];

  @Field({
    nullable: true,
    description:
      'Whether buyers can enter a discount code of the member plan. Left out on create: false.',
  })
  allowDiscountCodes?: boolean;

  @Field({
    nullable: true,
    description:
      'Whether subscriptions started with codes of this offer renew automatically. True needs renewalPaymentMethodId and a member plan that can be extended. Left out on create: false.',
  })
  autoRenew?: boolean;

  @Field(() => String, {
    nullable: true,
    description:
      'Payment method of the automatic renewal. Required when autoRenew is true, and the member plan must offer it for the periodicity; must be empty when autoRenew is false.',
  })
  renewalPaymentMethodId?: string | null;

  @Field({
    nullable: true,
    description:
      'Whether codes are issued and mailed at the order instead of once paid. Left out on create: false.',
  })
  issueBeforePayment?: boolean;

  @Field({
    nullable: true,
    description:
      'Whether codes can be redeemed before the purchase is paid. Only takes effect with issueBeforePayment. Left out on create: false.',
  })
  redeemBeforePayment?: boolean;
}

@ArgsType()
export class UpdateGiftCodeOfferInput extends PartialType(
  CreateGiftCodeOfferInput,
  ArgsType
) {
  @Field()
  id!: string;
}
