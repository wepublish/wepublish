import {
  Field,
  Float,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { NewsletterSkipReason } from '@prisma/client';

registerEnumType(NewsletterSkipReason, {
  name: 'NewsletterSkipReason',
  description: 'Why a send left a reader out (§6.4).',
});

@ObjectType()
export class NewsletterSkipCount {
  @Field(() => NewsletterSkipReason)
  reason!: NewsletterSkipReason;

  @Field(() => Int)
  count!: number;
}

@ObjectType({ description: 'Human clicks on one link of the issue.' })
export class NewsletterLinkStats {
  @Field(() => Int)
  position!: number;

  @Field()
  url!: string;

  @Field(() => String, { nullable: true })
  label!: string | null;

  @Field(() => Int)
  clicks!: number;

  @Field(() => Int)
  uniqueClicks!: number;
}

@ObjectType({
  description: 'Human opens and clicks in one hour of the first 72.',
})
export class NewsletterHourStats {
  @Field(() => Int, { description: 'Hours since the send started.' })
  hour!: number;

  @Field(() => Int)
  opens!: number;

  @Field(() => Int)
  clicks!: number;
}

@ObjectType({
  description: 'One recipient domain, where delivery problems show first.',
})
export class NewsletterDomainStats {
  @Field()
  domain!: string;

  @Field(() => Int)
  recipients!: number;

  @Field(() => Int)
  delivered!: number;

  @Field(() => Int)
  hardBounced!: number;

  @Field(() => Int)
  blocked!: number;

  @Field(() => Int)
  softBounced!: number;

  @Field(() => Int)
  uniqueHumanOpens!: number;

  @Field(() => Int)
  uniqueClicks!: number;
}

@ObjectType({
  description:
    'A send over SMTP in figures (§6.9). Rates are fractions (0.25 = 25 %), null while their denominator is 0. Engagement is likely human, not proven.',
})
export class NewsletterCampaignStats {
  @Field({
    description:
      'Raw events are gone and engagement is frozen: its rates divide by the delivered count at the roll-up.',
  })
  rolledUp!: boolean;

  @Field(() => Int, { description: 'Rows not skipped.' })
  recipients!: number;

  @Field(() => Int)
  skipped!: number;

  @Field(() => [NewsletterSkipCount])
  skippedByReason!: NewsletterSkipCount[];

  @Field(() => Int, { description: 'Still pending or being sent.' })
  inFlight!: number;

  @Field(() => Int)
  sent!: number;

  @Field(() => Int)
  failed!: number;

  @Field(() => Int, {
    description:
      'Handed over without an answer: may have gone out, never retried.',
  })
  unknown!: number;

  @Field(() => Int)
  hardBounced!: number;

  @Field(() => Float, {
    nullable: true,
    description:
      'Hard-bounced ÷ recipients; meaningful once the send has finished.',
  })
  hardBounceRate!: number | null;

  @Field(() => Int)
  blocked!: number;

  @Field(() => Int, {
    description:
      'Soft-bounced without a delivery or a hard bounce; counted as delivered.',
  })
  softBounced!: number;

  @Field(() => Int, {
    description:
      'Sent without a bounce or a block: the denominator of every rate.',
  })
  delivered!: number;

  @Field(() => Int, {
    description:
      'Delivery confirmed by the relay. A large gap to delivered means webhooks are not arriving.',
  })
  confirmedByRelay!: number;

  @Field(() => Int)
  uniqueHumanOpens!: number;

  @Field(() => Int, {
    description: 'Opened by Apple Mail Privacy Protection or a scanner only.',
  })
  machineOpens!: number;

  @Field(() => Int)
  uniqueClicks!: number;

  @Field(() => Int)
  unsubscribed!: number;

  @Field(() => Int)
  complained!: number;

  @Field(() => Float, { nullable: true })
  openRate!: number | null;

  @Field(() => Float, { nullable: true })
  clickThroughRate!: number | null;

  @Field(() => Float, { nullable: true })
  clickToOpenRate!: number | null;

  @Field(() => Float, { nullable: true })
  unsubscribeRate!: number | null;

  @Field(() => Float, {
    nullable: true,
    description: 'Warn above 0.001; Gmail’s limit is 0.003.',
  })
  complaintRate!: number | null;

  @Field(() => [NewsletterLinkStats])
  perLink!: NewsletterLinkStats[];

  @Field(() => [NewsletterHourStats], {
    description: 'Hours without a hit are left out.',
  })
  hourly!: NewsletterHourStats[];

  @Field(() => [NewsletterDomainStats], {
    description: 'The 25 largest domains.',
  })
  perDomain!: NewsletterDomainStats[];
}

@ObjectType({ description: 'What the campaign list shows of a send.' })
export class NewsletterStatsSummary {
  @Field(() => Int)
  recipients!: number;

  @Field(() => Int)
  delivered!: number;

  @Field(() => Float, { nullable: true })
  openRate!: number | null;

  @Field(() => Float, { nullable: true })
  clickThroughRate!: number | null;
}
