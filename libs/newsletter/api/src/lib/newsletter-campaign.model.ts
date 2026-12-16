import {
  ArgsType,
  Field,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  NewsletterCampaignChannel,
  NewsletterCampaignStatus,
  NewsletterSendStatus,
} from '@prisma/client';
import { Image } from '@wepublish/image/api';
import type { NewsletterDocument } from '@wepublish/newsletter/email';
import { GraphQLJSONObject } from 'graphql-type-json';

registerEnumType(NewsletterCampaignStatus, {
  name: 'NewsletterCampaignStatus',
});

registerEnumType(NewsletterCampaignChannel, {
  name: 'NewsletterCampaignChannel',
  description:
    'mailchimp: pushed as a Mailchimp draft. smtp: sent by us to a newsletter list.',
});

registerEnumType(NewsletterSendStatus, {
  name: 'NewsletterSendStatus',
  description: 'The send over SMTP; empty until it is scheduled (§6.4).',
});

@ObjectType()
export class NewsletterCampaign {
  @Field()
  id!: string;

  @Field()
  createdAt!: Date;

  @Field()
  modifiedAt!: Date;

  @Field()
  title!: string;

  @Field(() => GraphQLJSONObject)
  document!: NewsletterDocument;

  @Field(() => Int)
  blockCount!: number;

  @Field(() => NewsletterCampaignStatus)
  status!: NewsletterCampaignStatus;

  @Field({ nullable: true })
  mailchimpCampaignId?: string;

  @Field(() => Int, { nullable: true })
  mailchimpCampaignWebId?: number;

  @Field({ nullable: true })
  mailchimpEditUrl?: string;

  @Field(() => [Image])
  images!: Image[];

  @Field(() => NewsletterCampaignChannel)
  channel!: NewsletterCampaignChannel;

  @Field({
    nullable: true,
    description: 'The newsletter list an SMTP send goes to.',
  })
  listId?: string;

  @Field(() => NewsletterSendStatus, { nullable: true })
  sendStatus?: NewsletterSendStatus;

  @Field({
    nullable: true,
    description: 'Why the prepare failed, or why the send paused itself.',
  })
  sendError?: string;

  @Field({ nullable: true })
  scheduledAt?: Date;

  @Field({ nullable: true })
  startedAt?: Date;

  @Field({ nullable: true })
  finishedAt?: Date;

  @Field({ nullable: true, description: 'The subject chosen when scheduled.' })
  subject?: string;

  @Field({ nullable: true })
  trackOpens?: boolean;

  @Field({ nullable: true })
  trackClicks?: boolean;

  @Field({ nullable: true })
  utmCampaign?: string;

  @Field(() => Int, {
    description: 'The delivery rows of the send, skipped ones included.',
  })
  totalCount!: number;
}

@ObjectType()
export class NewsletterReport {
  @Field(() => Int)
  bytes!: number;

  @Field(() => [String])
  missingFooter!: string[];

  @Field(() => [String])
  missingArticles!: string[];

  @Field(() => [String], {
    description:
      'What a send over SMTP could not fill: unknown merge tags, system tags without an SMTP equivalent, conditions on groups or lists no list stands for, a missing unsubscribe link.',
  })
  smtpProblems!: string[];
}

@ObjectType()
export class MailchimpDraft {
  @Field()
  id!: string;

  @Field(() => Int)
  webId!: number;

  @Field()
  title!: string;

  @Field()
  editUrl!: string;
}

@ObjectType()
export class NewsletterPublishResult {
  @Field(() => MailchimpDraft)
  campaign!: MailchimpDraft;

  @Field()
  created!: boolean;

  @Field(() => NewsletterReport)
  report!: NewsletterReport;
}

@ObjectType()
export class NewsletterMergeTag {
  @Field()
  tag!: string;

  @Field()
  label!: string;

  @Field()
  description!: string;

  @Field({ nullable: true })
  kind?: string;
}

@ObjectType()
export class NewsletterInterestCategory {
  @Field()
  title!: string;

  @Field(() => [String])
  groups!: string[];
}

@ObjectType()
export class NewsletterMergeFields {
  @Field(() => [NewsletterMergeTag])
  fields!: NewsletterMergeTag[];

  @Field(() => [NewsletterInterestCategory])
  interests!: NewsletterInterestCategory[];

  @Field({ nullable: true })
  error?: string;
}

@ArgsType()
export class CreateNewsletterCampaignArgs {
  @Field()
  title!: string;

  @Field(() => GraphQLJSONObject, { nullable: true })
  document?: Record<string, unknown>;
}

@ArgsType()
export class UpdateNewsletterCampaignArgs {
  @Field()
  id!: string;

  @Field({ nullable: true })
  title?: string;

  @Field(() => GraphQLJSONObject)
  document!: Record<string, unknown>;

  @Field(() => NewsletterCampaignChannel, {
    nullable: true,
    description: 'Only before any schedule and any push to Mailchimp.',
  })
  channel?: NewsletterCampaignChannel;

  @Field(() => String, {
    nullable: true,
    description: 'null clears the list; left out keeps it.',
  })
  listId?: string | null;
}
