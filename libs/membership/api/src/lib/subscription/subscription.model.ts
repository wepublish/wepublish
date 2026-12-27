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
import {
  CURSOR_ID_DESCRIPTION,
  DateFilter,
  PaginatedType,
  PAYMENT_PERIODICITY_VALUES,
  SortOrder,
  TAKE_DESCRIPTION,
} from '@wepublish/utils/api';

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

export const SUBSCRIPTION_DEACTIVATION_REASON_VALUES = {
  none: { description: 'No reason was given.' },
  userSelfDeactivated: {
    description:
      'Cancelled by the reader, or ran out because autoRenew is off.',
  },
  invoiceNotPaid: {
    description: 'The invoice was still unpaid on its scheduledDeactivationAt.',
  },
  userReplacedSubscription: {
    description: 'Replaced by another subscription, for example an upgrade.',
  },
  chargeback: { description: 'The payer had the money returned.' },
};

registerEnumType(SubscriptionDeactivationReason, {
  name: 'SubscriptionDeactivationReason',
  valuesMap: SUBSCRIPTION_DEACTIVATION_REASON_VALUES,
});

registerEnumType(PaymentPeriodicity, {
  name: 'PaymentPeriodicity',
  valuesMap: PAYMENT_PERIODICITY_VALUES,
});

@ObjectType()
export class SubscriptionDeactivation {
  @Field({
    description: 'The day it ends or ended, not the day it was cancelled.',
  })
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

  @Field({ description: 'Cents for the whole period.' })
  amount!: number;

  @Field()
  isPaid!: boolean;

  @Field({ description: 'The invoice was cancelled without being paid.' })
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

  @Field(() => Boolean, {
    description:
      'false: the reader has not confirmed the sign-up yet; the nightly job skips it.',
  })
  confirmed!: boolean;

  @Field(() => PaymentPeriodicity)
  paymentPeriodicity!: PaymentPeriodicity;

  @Field(() => Float, {
    description:
      'Cents per month, also if it is paid yearly: one period costs this times its months.',
  })
  monthlyAmount!: number;

  @Field(() => Boolean, {
    description:
      'true: the next invoice is created automatically. false: it ends at paidUntil.',
  })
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

  @Field(() => Date, {
    nullable: true,
    description:
      'End of the paid time; null: never paid. createSubscription ignores it.',
  })
  paidUntil?: Date;

  @Field(() => Boolean, {
    description:
      'Whether it can be renewed at all; false is refused together with autoRenew: true.',
  })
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

  @Field(() => SubscriptionDeactivation, {
    nullable: true,
    description:
      'Set once it was cancelled, ran out or was not paid, even if it still runs until the date in here.',
  })
  deactivation?: SubscriptionDeactivation;

  @Field()
  url!: string;

  @Field(() => Boolean, {
    description:
      'Paid, or still in the grace period of the payment method. Ignores a cancellation: check deactivation.',
  })
  isActive!: boolean;

  @Field(() => Boolean, {
    description: 'Whether the reader can pay for the next period now.',
  })
  canExtend!: boolean;

  @Field({
    nullable: true,
    description:
      'Text or link of the member plan; only filled for staff, or for the owner while it is active.',
  })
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
  @Field({
    description:
      'updateSubscription fails without it, even if it stays the same.',
  })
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
  @Field({ description: 'When the period starts.' })
  startsAt!: Date;

  @Field({
    description: 'When the period ends; must be after startsAt.',
  })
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

  @Field({
    nullable: true,
    description:
      "Text of the period's invoice; left out: «Membership from <start> for <name>».",
  })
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
  @Field(() => Date, {
    nullable: true,
    description:
      'Started, paid and not ended at this time; the grace period does not count.',
  })
  activeAt?: Date;
  @Field(() => DateFilter, {
    nullable: true,
    description:
      'A condition on startsAt; only its comparison sets the direction.',
  })
  startsAtFrom?: DateFilter;
  @Field(() => DateFilter, {
    nullable: true,
    description: 'A second condition on startsAt; both must hold.',
  })
  startsAtTo?: DateFilter;
  @Field(() => DateFilter, {
    nullable: true,
    description:
      'A condition on paidUntil; only its comparison sets the direction.',
  })
  paidUntilFrom?: DateFilter;
  @Field(() => DateFilter, {
    nullable: true,
    description: 'A second condition on paidUntil; both must hold.',
  })
  paidUntilTo?: DateFilter;
  @Field(() => DateFilter, {
    nullable: true,
    description:
      'A condition on the day it ends or ended; only its comparison sets the direction.',
  })
  deactivationDateFrom?: DateFilter;
  @Field(() => DateFilter, {
    nullable: true,
    description:
      'A second condition on the day it ends or ended; both must hold.',
  })
  deactivationDateTo?: DateFilter;
  @Field(() => DateFilter, {
    nullable: true,
    description:
      'A condition on the day the cancellation was entered, not the day it takes effect.',
  })
  cancellationDateFrom?: DateFilter;
  @Field(() => DateFilter, {
    nullable: true,
    description:
      'A second condition on the day the cancellation was entered; both must hold.',
  })
  cancellationDateTo?: DateFilter;

  @Field(() => String, {
    nullable: true,
    description:
      'A value of SubscriptionDeactivationReason, e.g. invoiceNotPaid.',
  })
  deactivationReason?: SubscriptionDeactivationReason;

  @Field({ nullable: true })
  autoRenew?: boolean;

  @Field({ nullable: true })
  paymentMethodID?: string;

  @Field({ nullable: true })
  memberPlanID?: string;

  @Field(() => PaymentPeriodicity, { nullable: true })
  paymentPeriodicity?: PaymentPeriodicity;

  @Field({
    nullable: true,
    description:
      'true: only those of people with a postal address. false does nothing.',
  })
  userHasAddress?: boolean;

  @Field({ nullable: true })
  userID?: string;

  @Field(() => [String], {
    nullable: true,
    description: 'Any of these. An empty list finds nothing.',
  })
  userIDs?: string[];

  @Field(() => [String], {
    nullable: true,
    description: 'Any of these. An empty list finds nothing.',
  })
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

@ArgsType()
export class SubscriptionsCSVArgs extends OmitType(
  SubscriptionFilter,
  [] as const,
  ArgsType
) {}
