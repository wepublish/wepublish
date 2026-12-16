import {
  Field,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { NewsletterSendAlert } from './newsletter-send.service';

registerEnumType(NewsletterSendAlert, {
  name: 'NewsletterSendAlert',
  description:
    'stalled: nothing moved for a while and no job is alive; overdue: a scheduled send never started. Resume fixes both (§6.4).',
});

@InputType()
export class ScheduleNewsletterCampaignInput {
  @Field()
  subject!: string;

  @Field({
    description: 'Written into the document, where the renderer reads it.',
  })
  preheader!: string;

  @Field(() => Date, { nullable: true, description: 'Empty means now.' })
  scheduledAt?: Date | null;

  @Field(() => Boolean, {
    nullable: true,
    description: "Empty means the medium's setting.",
  })
  trackOpens?: boolean | null;

  @Field(() => Boolean, {
    nullable: true,
    description: "Empty means the medium's setting.",
  })
  trackClicks?: boolean | null;

  @Field(() => String, {
    nullable: true,
    description: 'Empty means no UTM parameters.',
  })
  utmCampaign?: string | null;
}

@ObjectType({ description: 'The delivery rows of a send by state.' })
export class NewsletterDeliveryCounts {
  @Field(() => Int)
  pending!: number;

  @Field(() => Int)
  sending!: number;

  @Field(() => Int)
  sent!: number;

  @Field(() => Int)
  failed!: number;

  @Field(() => Int)
  skipped!: number;

  @Field(() => Int, {
    description: 'Handed over without an answer: may have gone out.',
  })
  unknown!: number;

  @Field(() => Int)
  total!: number;
}

@ObjectType({
  description:
    'What the send dialog shows before a send: the expected end is the start plus (queuedAhead + recipients) ÷ ratePerHour.',
})
export class NewsletterSendEstimate {
  @Field(() => Int, {
    description: 'Who would get the mail now, one per address.',
  })
  recipients!: number;

  @Field(() => Int, {
    description:
      'Readers the send would skip: dead, placeholder, soft-bouncing or shared addresses.',
  })
  skipped!: number;

  @Field(() => Int, {
    description:
      'Mails of other running sends still waiting for the same relay.',
  })
  queuedAhead!: number;

  @Field(() => Int, {
    description: 'The relay rate, NEWSLETTER_SEND_RATE_PER_HOUR.',
  })
  ratePerHour!: number;
}
