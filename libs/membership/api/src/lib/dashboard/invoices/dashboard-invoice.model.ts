import {
  Field,
  Float,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { Currency } from '@prisma/client';

registerEnumType(Currency, {
  name: 'Currency',
});

@ObjectType()
export class DashboardInvoice {
  @Field({ nullable: true })
  paidAt?: Date;

  @Field()
  dueAt!: Date;

  @Field({ nullable: true })
  memberPlan?: string;

  @Field(type => Int)
  amount!: number;
}

@ObjectType()
export class RevenueSummaryMemberPlan {
  @Field(() => String, {
    nullable: true,
    description:
      'Name of the member plan. Plans with the same name are added up. Null: invoices without a subscription.',
  })
  memberPlan!: string | null;

  @Field(() => Float, {
    description: 'Revenue in cents. Same definition as RevenueSummary.amount.',
  })
  amount!: number;

  @Field(() => Int, { description: 'Number of invoices in amount.' })
  invoiceCount!: number;
}

@ObjectType()
export class RevenueSummaryMonth {
  @Field({
    description:
      'Calendar month as YYYY-MM, e.g. 2026-11, in the time zone of the server (normally UTC). The first and the last month cover only their part of the range.',
  })
  month!: string;

  @Field(() => Float, {
    description:
      'Revenue in cents, by the date of payment. Same definition as RevenueSummary.amount.',
  })
  amount!: number;

  @Field(() => Int, { description: 'Number of invoices in amount.' })
  invoiceCount!: number;
}

@ObjectType()
export class RevenueSummary {
  @Field({ description: 'Start of the range, included.' })
  start!: Date;

  @Field({ description: 'End of the range, not included.' })
  end!: Date;

  @Field(() => Currency, {
    description:
      'All figures of this entry are about invoices in this currency only.',
  })
  currency!: Currency;

  @Field(() => Float, {
    description:
      'Revenue in cents: total of the invoices paid in the range. Invoices set as paid by hand are not included, see manuallyPaidAmount.',
  })
  amount!: number;

  @Field(() => Int, { description: 'Number of invoices in amount.' })
  invoiceCount!: number;

  @Field(() => Float, {
    description:
      'Total in cents of the invoices that someone set as paid by hand in the range. Not included in amount.',
  })
  manuallyPaidAmount!: number;

  @Field(() => Int, {
    description: 'Number of invoices in manuallyPaidAmount.',
  })
  manuallyPaidCount!: number;

  @Field(() => Float, {
    description:
      'Total in cents of the invoices due in the range that are neither paid nor cancelled as of now. Not included in amount.',
  })
  openAmount!: number;

  @Field(() => Int, { description: 'Number of invoices in openAmount.' })
  openCount!: number;

  @Field(() => [RevenueSummaryMemberPlan], {
    description:
      'The revenue by member plan, highest amount first. The amounts add up to amount.',
  })
  byMemberPlan!: RevenueSummaryMemberPlan[];

  @Field(() => [RevenueSummaryMonth], {
    description:
      'The revenue by calendar month, oldest first, months without revenue included. The amounts add up to amount.',
  })
  byMonth!: RevenueSummaryMonth[];
}
