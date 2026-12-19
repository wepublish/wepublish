import {
  ArgsType,
  Field,
  InputType,
  Float,
  Int,
  ObjectType,
  OmitType,
  PartialType,
  PickType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  PaymentPeriodicity,
  Currency,
  SubscriptionDeactivationReason,
} from '@prisma/client';
import { HasMemberPlan, MemberPlan } from '@wepublish/member-plan/api';
import { HasPaymentMethod, PaymentMethod } from '@wepublish/payment/api';
import { HasUser, User } from '@wepublish/user/api';
import { Property, PropertyInput } from '@wepublish/property/api';
import { DateFilter, PaginatedType, SortOrder } from '@wepublish/utils/api';

export enum SubscriptionSort {
  CreatedAt = 'CreatedAt',
  ModifiedAt = 'ModifiedAt',
}

registerEnumType(Currency, {
  name: 'Currency',
});

registerEnumType(SubscriptionSort, {
  name: 'SubscriptionSort',
});

registerEnumType(SubscriptionDeactivationReason, {
  name: 'SubscriptionDeactivationReason',
});

registerEnumType(PaymentPeriodicity, {
  name: 'PaymentPeriodicity',
});

@ObjectType()
export class SubscriptionDeactivation {
  @Field()
  date!: Date;

  @Field(() => SubscriptionDeactivationReason)
  reason!: SubscriptionDeactivationReason;
}

@ObjectType({})
export class SubscriptionPeriod {
  @Field()
  id!: string;
  @Field()
  createdAt!: Date;
  @Field()
  modifiedAt!: Date;

  @Field()
  startsAt!: Date;
  @Field()
  endsAt!: Date;

  @Field(() => PaymentPeriodicity)
  paymentPeriodicity!: PaymentPeriodicity;

  @Field()
  invoiceID!: string;

  @Field()
  amount!: number;

  @Field()
  isPaid!: boolean;

  @Field()
  isCanceled!: boolean;
}

@ObjectType({
  implements: () => [HasUser, HasPaymentMethod, HasMemberPlan],
})
export class PublicSubscription
  implements HasUser, HasPaymentMethod, HasMemberPlan
{
  @Field()
  id!: string;
  @Field()
  createdAt!: Date;
  @Field()
  modifiedAt!: Date;

  @Field(() => Boolean)
  confirmed!: boolean;

  @Field(() => PaymentPeriodicity)
  paymentPeriodicity!: PaymentPeriodicity;

  @Field(() => Float)
  monthlyAmount!: number;

  @Field(() => Boolean)
  autoRenew!: boolean;

  @Field()
  startsAt!: Date;

  @Field(() => String, {
    nullable: true,
    description:
      '«Abo-Start»: the printed issue the subscription starts with, or with firstPrintIssueAfter the one it follows.',
  })
  firstPrintIssueId?: string | null;

  @Field(() => Boolean, {
    nullable: true,
    description:
      'The subscription starts with the issue shipped after firstPrintIssueId: the reader chose the upcoming issue before it was created.',
  })
  firstPrintIssueAfter?: boolean | null;

  @Field(() => Date, { nullable: true })
  paidUntil?: Date;

  @Field(() => Boolean)
  extendable!: boolean;

  @Field(() => Date, {
    nullable: true,
    description: `When the subscription was imported from another system. Null for a subscription created here.`,
  })
  importedAt?: Date;

  @Field(() => Boolean, {
    description: `Imported from another system and not paid for here yet. The first payment registered here ends it.`,
  })
  legacy!: boolean;

  @Field(() => [Property])
  properties!: Property[];

  @Field(() => SubscriptionDeactivation, { nullable: true })
  deactivation?: SubscriptionDeactivation;

  @Field()
  url!: string;

  @Field(() => Boolean)
  isActive!: boolean;

  @Field(() => Boolean)
  canExtend!: boolean;

  @Field({ nullable: true })
  externalReward?: string;

  @Field(() => [SubscriptionPeriod])
  periods!: SubscriptionPeriod[];

  @Field(() => Currency)
  currency!: Currency;

  userID!: string;
  user!: User;

  paymentMethodID!: string;
  paymentMethod!: PaymentMethod;

  memberPlanID!: string;
  memberPlan!: MemberPlan;
}

@ObjectType()
export class PublicSubscriptionConnection extends PaginatedType(
  PublicSubscription
) {}

@ArgsType()
export class CreatePublicSubscriptionInput extends PickType(
  PublicSubscription,
  [
    'paymentPeriodicity',
    'monthlyAmount',
    'autoRenew',
    'startsAt',
    'firstPrintIssueId',
    'firstPrintIssueAfter',
    'paidUntil',
    'extendable',
    // Bugged, seems like PickType ignores `implements` meta
    'paymentMethodID',
    'userID',
    'memberPlanID',
  ] as const,
  ArgsType
) {
  @Field(() => [PropertyInput])
  properties!: PropertyInput[];

  @Field()
  override userID!: string;
  @Field()
  override memberPlanID!: string;
  @Field()
  override paymentMethodID!: string;

  @Field(() => Boolean, {
    nullable: true,
    description:
      'When true, suppress the subscribe mail to the user, e.g. when an editor chose not to mail the reader or for bulk imports.',
  })
  skipMail?: boolean;
}

@InputType()
export class ImportSubscriptionPeriodInput {
  @Field()
  startsAt!: Date;

  @Field()
  endsAt!: Date;

  @Field(() => Int, { description: 'What the period cost, in cents.' })
  amount!: number;

  @Field(() => Boolean, {
    description: 'Whether the invoice of the period was paid.',
  })
  paid!: boolean;

  @Field({
    nullable: true,
    description: 'When a paid period was paid; its start when left out.',
  })
  paidAt?: Date;

  @Field({ nullable: true })
  invoiceDescription?: string;
}

@ArgsType()
export class ImportPublicSubscriptionInput extends OmitType(
  CreatePublicSubscriptionInput,
  [] as const,
  ArgsType
) {
  @Field(() => [ImportSubscriptionPeriodInput], {
    nullable: true,
    description:
      'The billing history of the other system: one invoice and one period per entry, in place of the single one made up from startsAt and paidUntil. Without a paidUntil the subscription is paid until the end of the last paid entry. An unpaid entry that is over is imported as a cancelled invoice; only a running or coming one stays open.',
  })
  periods?: ImportSubscriptionPeriodInput[];

  @Field(() => SubscriptionDeactivationReason, {
    nullable: true,
    description:
      'Imports the subscription as ended, without a mail and without asking the payment provider: at paidUntil when that is still ahead, else now.',
  })
  deactivationReason?: SubscriptionDeactivationReason;
}

@ArgsType()
export class UpdatePublicSubscriptionInput extends PartialType(
  OmitType(CreatePublicSubscriptionInput, ['skipMail'] as const, ArgsType),
  ArgsType
) {
  @Field()
  id!: string;

  @Field(() => Date, {
    nullable: true,
    deprecationReason:
      'Ignored. Use firstPrintIssueId: the subscription stores the issue, no longer a day.',
    description:
      '«Abo-Start» as a day. Still accepted, so an editor opened before a release can save, and no longer stored.',
  })
  firstPrintIssueFrom?: Date | null;
}

@ArgsType()
export class UpdateSubscriptionPaymentMethodArgs {
  @Field()
  subscriptionId!: string;

  @Field({
    description: `The payment method the subscription is expected to be on; it is only moved while it still is.`,
  })
  fromPaymentMethodId!: string;

  @Field()
  toPaymentMethodId!: string;
}

@ArgsType()
export class CorrectSubscriptionPeriodArgs {
  @Field()
  subscriptionId!: string;

  @Field({
    description:
      'The period to correct. It has to be the latest one of the subscription.',
  })
  periodId!: string;

  @Field(() => PaymentPeriodicity, {
    description:
      'The periodicity the period was really sold with. The subscription gets it too.',
  })
  paymentPeriodicity!: PaymentPeriodicity;

  @Field({
    description: 'The last day the period really covers.',
  })
  endsAt!: Date;
}

@ArgsType()
export class CancelPublicSubscriptionInput extends PickType(
  SubscriptionDeactivation,
  ['reason'] as const,
  ArgsType
) {
  @Field()
  id!: string;

  @Field(() => Boolean, {
    nullable: true,
    description:
      'When true, suppress the subscription-deactivation mail, e.g. when an editor chose not to mail the reader, or for bulk migrations of already-cancelled subscriptions.',
  })
  skipMail?: boolean;
}

@InputType()
export class SubscriptionFilter {
  @Field(() => Date, { nullable: true })
  activeAt?: Date;
  @Field(() => DateFilter, { nullable: true })
  startsAtFrom?: DateFilter;
  @Field(() => DateFilter, { nullable: true })
  startsAtTo?: DateFilter;
  @Field(() => DateFilter, { nullable: true })
  paidUntilFrom?: DateFilter;
  @Field(() => DateFilter, { nullable: true })
  paidUntilTo?: DateFilter;
  @Field(() => DateFilter, { nullable: true })
  deactivationDateFrom?: DateFilter;
  @Field(() => DateFilter, { nullable: true })
  deactivationDateTo?: DateFilter;
  @Field(() => DateFilter, { nullable: true })
  cancellationDateFrom?: DateFilter;
  @Field(() => DateFilter, { nullable: true })
  cancellationDateTo?: DateFilter;

  @Field(() => String, { nullable: true })
  deactivationReason?: SubscriptionDeactivationReason;

  @Field({ nullable: true })
  autoRenew?: boolean;

  @Field({ nullable: true })
  paymentMethodID?: string;

  @Field({ nullable: true })
  memberPlanID?: string;

  @Field(() => PaymentPeriodicity, { nullable: true })
  paymentPeriodicity?: PaymentPeriodicity;

  @Field({ nullable: true })
  userHasAddress?: boolean;

  @Field({ nullable: true })
  userID?: string;

  @Field(() => [String], { nullable: true })
  userIDs?: string[];

  @Field(() => [String], { nullable: true })
  subscriptionIDs?: string[];

  @Field({ nullable: true })
  extendable?: boolean;

  @Field({
    nullable: true,
    description: `true keeps only legacy subscriptions: imported from another system and not paid for here yet. false keeps the rest.`,
  })
  legacy?: boolean;
}

@ArgsType()
export class SubscriptionListArgs {
  @Field(() => SubscriptionFilter, { nullable: true })
  filter?: SubscriptionFilter;

  @Field(type => SubscriptionSort, {
    nullable: true,
    defaultValue: SubscriptionSort.ModifiedAt,
  })
  sort?: SubscriptionSort;

  @Field(type => SortOrder, {
    nullable: true,
    defaultValue: SortOrder.Ascending,
  })
  order?: SortOrder;

  @Field(type => Int, { nullable: true, defaultValue: 10 })
  take?: number;

  @Field(type => Int, { nullable: true, defaultValue: 0 })
  skip?: number;

  @Field({ nullable: true })
  cursorId?: string;
}

@ArgsType()
export class SubscriptionsCSVArgs extends OmitType(
  SubscriptionFilter,
  [] as const,
  ArgsType
) {}
