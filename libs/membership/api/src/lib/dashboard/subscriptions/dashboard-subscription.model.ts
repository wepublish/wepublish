import {
  Field,
  Float,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  PaymentPeriodicity,
  SubscriptionDeactivationReason,
} from '@prisma/client';
import { PAYMENT_PERIODICITY_VALUES } from '@wepublish/utils/api';
import { SUBSCRIPTION_DEACTIVATION_REASON_VALUES } from '../../subscription/subscription.model';

registerEnumType(SubscriptionDeactivationReason, {
  name: 'SubscriptionDeactivationReason',
  valuesMap: SUBSCRIPTION_DEACTIVATION_REASON_VALUES,
});

registerEnumType(PaymentPeriodicity, {
  name: 'PaymentPeriodicity',
  valuesMap: PAYMENT_PERIODICITY_VALUES,
});

@ObjectType()
export class DashboardSubscription {
  @Field()
  startsAt!: Date;

  @Field({ nullable: true })
  endsAt?: Date;

  @Field({ nullable: true })
  deactivationDate?: Date;

  @Field({ nullable: true })
  renewsAt?: Date;

  @Field()
  memberPlan!: string;

  @Field(type => PaymentPeriodicity)
  paymentPeriodicity!: PaymentPeriodicity;

  @Field(type => Float)
  monthlyAmount!: number;

  @Field(type => SubscriptionDeactivationReason, { nullable: true })
  reasonForDeactivation?: SubscriptionDeactivationReason;
}

@ObjectType()
export class AnonymousSubscriber {
  @Field(() => String, { nullable: true })
  firstName!: string | null;

  @Field({ description: 'When the subscription was created.' })
  createdAt!: Date;
}

@ObjectType()
export class DailySubscriptionStatsUser {
  @Field()
  id!: string;

  @Field()
  name!: string;

  @Field(() => String, { nullable: true })
  firstName?: string | null;

  @Field()
  email!: string;

  @Field({ nullable: true })
  subscriptionID?: string;
}

@ObjectType()
export class DailyPredictedSubscriptionRenewalCount {
  @Field(() => Int)
  high!: number;

  @Field(() => Int)
  low!: number;

  @Field(() => Int)
  total!: number;

  @Field(() => Int)
  perDayHighProbability!: number;

  @Field(() => Int)
  perDayLowProbability!: number;
}

@ObjectType()
export class DailySubscriptionStats {
  @Field()
  date!: string;

  @Field(() => Int)
  totalActiveSubscriptionCount!: number;

  @Field(() => Int)
  createdSubscriptionCount!: number;

  @Field(type => [DailySubscriptionStatsUser])
  createdSubscriptionUsers!: DailySubscriptionStatsUser[];

  @Field(() => Int)
  overdueSubscriptionCount!: number;

  @Field(type => [DailySubscriptionStatsUser])
  overdueSubscriptionUsers!: DailySubscriptionStatsUser[];

  @Field(() => Int)
  replacedSubscriptionCount!: number;

  @Field(type => [DailySubscriptionStatsUser])
  replacedSubscriptionUsers!: DailySubscriptionStatsUser[];

  @Field(() => Int)
  renewedSubscriptionCount!: number;

  @Field(type => [DailySubscriptionStatsUser])
  renewedSubscriptionUsers!: DailySubscriptionStatsUser[];

  @Field(() => Int)
  deactivatedSubscriptionCount!: number;

  @Field(type => [DailySubscriptionStatsUser])
  deactivatedSubscriptionUsers!: DailySubscriptionStatsUser[];

  @Field(() => Int)
  endingSubscriptionCount!: number;

  @Field(type => [DailySubscriptionStatsUser])
  endingSubscriptionUsers!: DailySubscriptionStatsUser[];

  @Field(() => DailyPredictedSubscriptionRenewalCount)
  predictedSubscriptionRenewalCount!: DailyPredictedSubscriptionRenewalCount;

  @Field(() => [DailySubscriptionStatsUser])
  predictedSubscriptionRenewalUsersHighProbability!: DailySubscriptionStatsUser[];

  @Field(() => [DailySubscriptionStatsUser])
  predictedSubscriptionRenewalUsersLowProbability!: DailySubscriptionStatsUser[];
}

@ObjectType()
export class SubscriptionSummaryMemberPlan {
  @Field({ description: 'ID of the member plan.' })
  memberPlanId!: string;

  @Field({ description: 'Name of the member plan.' })
  memberPlan!: string;

  @Field(() => Int, {
    description:
      'Subscriptions of this plan active at the end of the last day. Same definition as SubscriptionSummary.activeAtEnd.',
  })
  activeAtEnd!: number;

  @Field(() => Int, {
    description:
      'New subscriptions of this plan in the range, without upgrades. Same definition as SubscriptionSummary.created.',
  })
  created!: number;

  @Field(() => Int, {
    description:
      'Subscriptions of this plan that ended by deactivation in the range, without upgrades. Same definition as SubscriptionSummary.deactivated.',
  })
  deactivated!: number;
}

@ObjectType()
export class SubscriptionSummaryMonth {
  @Field({
    description:
      'Calendar month as YYYY-MM, e.g. 2026-11. The first and the last month cover only their days within the range.',
  })
  month!: string;

  @Field(() => Int, {
    description:
      'Subscriptions active at the end of the month, or at the end of the last day for the last month. Same definition as SubscriptionSummary.activeAtEnd.',
  })
  activeAtEnd!: number;

  @Field(() => Int, {
    description:
      'New subscriptions in the month, without upgrades. Same definition as SubscriptionSummary.created.',
  })
  created!: number;

  @Field(() => Int, {
    description:
      'Upgrades in the month. Same definition as SubscriptionSummary.replaced.',
  })
  replaced!: number;

  @Field(() => Int, {
    description:
      'Renewals in the month. Same definition as SubscriptionSummary.renewed.',
  })
  renewed!: number;

  @Field(() => Int, {
    description:
      'Subscriptions that ended by deactivation in the month, without upgrades. Same definition as SubscriptionSummary.deactivated.',
  })
  deactivated!: number;
}

@ObjectType()
export class SubscriptionSummaryDeactivationReason {
  @Field(() => SubscriptionDeactivationReason, {
    description: 'Why the subscriptions were deactivated.',
  })
  reason!: SubscriptionDeactivationReason;

  @Field(() => Int, {
    description: 'Deactivated subscriptions with this reason in the range.',
  })
  count!: number;
}

@ObjectType()
export class SubscriptionSummary {
  @Field({ description: 'First moment of the first day covered.' })
  start!: Date;

  @Field({
    description:
      'Last moment of the last day covered. If the requested end is on a day before start, no day is covered and this is the end of the day before start.',
  })
  end!: Date;

  @Field(() => Int, {
    description:
      'Subscriptions active at the end of the day before start, i.e. when the range begins. Same definition as activeAtEnd.',
  })
  activeAtStart!: number;

  @Field(() => Int, {
    description:
      'Subscriptions active at the end of the last day: created by then and paid at least until then, cancelled ones included while still paid. Uses the paid-until date as it is now, so for a day in the future it is what is already paid, not a forecast.',
  })
  activeAtEnd!: number;

  @Field(() => Int, {
    description:
      'New subscriptions: created in the range and paid (a paid-until date is set). Upgrades are not included, see replaced.',
  })
  created!: number;

  @Field(() => Int, {
    description:
      'Upgrades: subscriptions created in the range that replace an earlier one and are paid. Counted neither in created nor in deactivated.',
  })
  replaced!: number;

  @Field(() => Int, {
    description:
      'Renewals: a new period of an earlier created subscription starts in the range and is paid. Counts renewals, not subscriptions: a monthly one can count once per month.',
  })
  renewed!: number;

  @Field(() => Int, {
    description:
      'Subscriptions that ended by deactivation in the range, by the date the deactivation takes effect. Upgrades and subscriptions never paid are not included.',
  })
  deactivated!: number;

  @Field(() => Int, {
    description:
      'Subscriptions whose paid time ran out on the day before one of the days in the range and that are neither renewed nor deactivated as of now.',
  })
  overdue!: number;

  @Field(() => Int, {
    nullable: true,
    description:
      'Percent: renewed and replaced among all that were to be renewed (renewed, replaced, deactivated and overdue). Null if there were none.',
  })
  renewalRate?: number | null;

  @Field(() => Int, {
    nullable: true,
    description:
      'Percent: deactivated and overdue among all that were to be renewed. 100 minus renewalRate.',
  })
  cancellationRate?: number | null;

  @Field(() => Int, {
    description:
      'From now on: subscriptions due for renewal in the range, with automatic renewal on, for the first time. Whether they renew depends on payment.',
  })
  upcomingFirstRenewals!: number;

  @Field(() => Int, {
    description:
      'From now on: subscriptions due for renewal in the range, with automatic renewal on, that renewed before. Whether they renew depends on payment.',
  })
  upcomingRepeatRenewals!: number;

  @Field(() => Int, {
    description:
      'From now on: subscriptions whose paid time runs out in the range, with automatic renewal off and not cancelled. Cancelled ones are in upcomingDeactivations.',
  })
  ending!: number;

  @Field(() => Int, {
    description:
      'After today: subscriptions whose deactivation takes effect in the range, such as cancelled ones paid until then. Upgrades and subscriptions never paid are not included.',
  })
  upcomingDeactivations!: number;

  @Field(() => [SubscriptionSummaryMemberPlan], {
    description:
      'Figures per member plan, most active subscriptions first. Plans with only zeros are left out.',
  })
  byMemberPlan!: SubscriptionSummaryMemberPlan[];

  @Field(() => [SubscriptionSummaryMonth], {
    description: 'Figures per calendar month, oldest first.',
  })
  byMonth!: SubscriptionSummaryMonth[];

  @Field(() => [SubscriptionSummaryDeactivationReason], {
    description:
      'The deactivated subscriptions by reason, most frequent first. The counts add up to deactivated.',
  })
  deactivationReasons!: SubscriptionSummaryDeactivationReason[];
}
