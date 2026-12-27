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
import { PaymentPeriodicity, SubscriptionEvent } from '@prisma/client';
import { MemberPlan } from '@wepublish/member-plan/api';
import { PaymentMethod } from '@wepublish/payment/api';
import { PAYMENT_PERIODICITY_VALUES } from '@wepublish/utils/api';

registerEnumType(PaymentPeriodicity, {
  name: 'PaymentPeriodicity',
  valuesMap: PAYMENT_PERIODICITY_VALUES,
});

registerEnumType(SubscriptionEvent, {
  name: 'SubscriptionEvent',
  valuesMap: {
    SUBSCRIBE: { description: 'At the sign-up.' },
    CONFIRM_SUBSCRIPTION: {
      description: 'At the sign-up, if the reader has to confirm it first.',
    },
    INVOICE_CREATION: {
      description: 'When the invoice for the next period is created.',
    },
    RENEWAL_SUCCESS: { description: 'A renewal was charged automatically.' },
    RENEWAL_FAILED: {
      description: 'A renewal could not be charged automatically.',
    },
    DEACTIVATION_UNPAID: {
      description: 'Ended because the invoice stayed unpaid.',
    },
    DEACTIVATION_BY_USER: {
      description: 'Cancelled for any reason but an unpaid invoice.',
    },
    CUSTOM: { description: 'On the day set in daysAwayFromEnding.' },
  },
});

@ObjectType()
export class MailTemplateRef {
  @Field()
  id!: string;

  @Field()
  name!: string;
}

@ObjectType()
export class SubscriptionInterval {
  @Field()
  id!: string;

  @Field(() => Int, {
    nullable: true,
    description: 'Days from the end of the subscription; negative: before it.',
  })
  daysAwayFromEnding?: number;

  @Field(() => MailTemplateRef, { nullable: true })
  mailTemplate!: MailTemplateRef | null;

  @Field(() => SubscriptionEvent)
  event!: SubscriptionEvent;

  @Field({
    description:
      'Users in letter mode get this event printed instead of mailed.',
  })
  sendAsLetter!: boolean;

  @Field(() => Int, {
    nullable: true,
    description:
      'RENEWAL_FAILED only: the email about a renewal that keeps failing is repeated every so many days. Null sends it once per invoice.',
  })
  mailRepeatDays!: number | null;

  @Field(() => Int, {
    nullable: true,
    description:
      'RENEWAL_FAILED only: the letter about a renewal that keeps failing is repeated every so many days. Null sends it once per invoice.',
  })
  letterRepeatDays!: number | null;
}

@ObjectType({
  description:
    'The earliest day an event of a flow may lie on, and what holds it there.',
})
export class SubscriptionFlowEarliestDay {
  @Field(() => Int, {
    description:
      'Days away from the end of the subscription, negative: before it ends.',
  })
  days!: number;

  @Field(() => PaymentPeriodicity, {
    nullable: true,
    description:
      'The shortest periodicity a member plan flow applies to, which sets the day. Null for the default flow: its day is fixed.',
  })
  periodicity!: PaymentPeriodicity | null;
}

@ObjectType()
export class SubscriptionFlowModel {
  @Field()
  id!: string;

  @Field()
  default!: boolean;

  @Field({
    description:
      'A flow for the matching subscriptions of every member plan. It comes after the flows of the plan itself and before the default flow, and has no memberPlan.',
  })
  allMemberPlans!: boolean;

  @Field({
    description:
      'An inactive flow is skipped: its subscriptions fall to the next flow. The default flow is always active.',
  })
  active!: boolean;

  @Field(() => MemberPlan, { nullable: true })
  memberPlan?: MemberPlan;

  @Field(() => [PaymentMethod])
  paymentMethods!: PaymentMethod[];

  @Field(() => [PaymentPeriodicity])
  periodicities!: PaymentPeriodicity[];

  @Field(() => [Boolean])
  autoRenewal!: boolean[];

  @Field(() => [Boolean], {
    description: `Whom the flow is for: legacy subscriptions (true, imported and not paid for here yet), all the others (false), or both.`,
  })
  legacy!: boolean[];

  @Field(() => [SubscriptionInterval])
  intervals!: SubscriptionInterval[];

  @Field(() => Int)
  numberOfSubscriptions!: number;

  @Field(() => SubscriptionFlowEarliestDay, {
    description:
      'The earliest day an event of this flow may lie on. Follows from the shortest periodicity the flow applies to.',
  })
  earliestDay!: SubscriptionFlowEarliestDay;
}

@InputType({
  description:
    'What a list of flows is narrowed by. Each given field narrows the count of every flow to the subscriptions with one of its values.',
})
export class SubscriptionFlowCountFilter {
  @Field(() => [String], { nullable: true })
  memberPlanIds?: string[];

  @Field(() => [String], { nullable: true })
  paymentMethodIds?: string[];

  @Field(() => [PaymentPeriodicity], { nullable: true })
  periodicities?: PaymentPeriodicity[];

  @Field(() => [Boolean], { nullable: true })
  autoRenewal?: boolean[];
}

@ArgsType()
export class SubscriptionIntervalCreateInput {
  @Field()
  subscriptionFlowId!: string;

  @Field(() => Int, { nullable: true })
  daysAwayFromEnding?: number;

  @Field({ nullable: true })
  mailTemplateId?: string;

  @Field(() => SubscriptionEvent)
  event!: SubscriptionEvent;

  @Field({ nullable: true })
  sendAsLetter?: boolean;

  @Field(() => Int, {
    nullable: true,
    description:
      'RENEWAL_FAILED only. Days between two emails about the same failed renewal; null for once only. Left out, a new event starts at 1 and an update leaves the value.',
  })
  mailRepeatDays?: number | null;

  @Field(() => Int, {
    nullable: true,
    description:
      'RENEWAL_FAILED only. Days between two letters about the same failed renewal; null for once only. Left out, a new event starts at once only and an update leaves the value.',
  })
  letterRepeatDays?: number | null;
}

@ArgsType()
export class SubscriptionIntervalUpdateInput extends PartialType(
  PickType(SubscriptionIntervalCreateInput, [
    'daysAwayFromEnding',
    'mailTemplateId',
    'sendAsLetter',
    'mailRepeatDays',
    'letterRepeatDays',
  ] as const),
  ArgsType
) {
  @Field()
  id!: string;
}

@ArgsType()
export class SubscriptionFlowModelCreateInput {
  @Field({
    nullable: true,
    description:
      'The member plan the flow is for. Leave out with allMemberPlans.',
  })
  memberPlanId?: string;

  @Field({
    nullable: true,
    description:
      'Creates the flow for the matching subscriptions of every member plan instead of one.',
  })
  allMemberPlans?: boolean;

  @Field(() => [String])
  paymentMethodIds!: string[];

  @Field(() => [PaymentPeriodicity])
  periodicities!: PaymentPeriodicity[];

  @Field(() => [Boolean])
  autoRenewal!: boolean[];

  @Field(() => [Boolean], {
    nullable: true,
    description: `Whom the flow is for: legacy subscriptions (true), all the others (false), or both, which is the default. Anything but both needs the legacy-subscriptions feature.`,
  })
  legacy?: boolean[];
}

@ArgsType()
export class SubscriptionFlowModelUpdateInput extends PartialType(
  OmitType(SubscriptionFlowModelCreateInput, [
    'memberPlanId',
    'allMemberPlans',
  ] as const),
  ArgsType
) {
  @Field()
  id!: string;
}
