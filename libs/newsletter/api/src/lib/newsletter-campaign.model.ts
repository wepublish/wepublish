import {
  ArgsType,
  Field,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { NewsletterCampaignStatus } from '@prisma/client';
import { Image } from '@wepublish/image/api';
import type { NewsletterDocument } from '@wepublish/newsletter/email';
import { CLIP_LIMIT_BYTES, CLIP_WARN_RATIO } from '@wepublish/newsletter/email';
import { GraphQLJSONObject } from 'graphql-type-json';
import { NEWSLETTER_DOCUMENT_FORMAT } from './document-format';

registerEnumType(NewsletterCampaignStatus, {
  name: 'NewsletterCampaignStatus',
  valuesMap: {
    archived: {
      description:
        'Hidden from the list unless includeArchived is true; not deleted.',
    },
  },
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

  @Field(() => GraphQLJSONObject, {
    description: `The issue's content.\n${NEWSLETTER_DOCUMENT_FORMAT}`,
  })
  document!: NewsletterDocument;

  @Field(() => Int, { description: 'Number of blocks in document.' })
  blockCount!: number;

  @Field(() => NewsletterCampaignStatus)
  status!: NewsletterCampaignStatus;

  @Field({
    nullable: true,
    description: 'Set once the issue was saved as a draft in Mailchimp.',
  })
  mailchimpCampaignId?: string;

  @Field(() => Int, {
    nullable: true,
    description:
      "Mailchimp's numeric id of the draft, used in links into the Mailchimp admin. Null until publishNewsletterCampaign has run.",
  })
  mailchimpCampaignWebId?: number;

  @Field({
    nullable: true,
    description:
      'Link to edit the draft in the Mailchimp admin. Null until publishNewsletterCampaign has run, or when no Mailchimp integration is set up.',
  })
  mailchimpEditUrl?: string;

  @Field(() => [Image])
  images!: Image[];
}

const CLIP_WARN_BYTES = Math.ceil(CLIP_LIMIT_BYTES * CLIP_WARN_RATIO);

@ObjectType()
export class NewsletterReport {
  @Field(() => Int, {
    description: `Size of the finished HTML in bytes (UTF-8). Gmail clips a mail over ${CLIP_LIMIT_BYTES / 1024} KB (${CLIP_LIMIT_BYTES} bytes) and cuts off its end, the footer with the unsubscribe link; the editor warns from ${CLIP_WARN_RATIO * 100} % (${CLIP_WARN_BYTES} bytes), because Mailchimp makes the sent mail larger.`,
  })
  bytes!: number;

  @Field(() => [String], {
    description: 'What Mailchimp demands in the footer and is not there.',
  })
  missingFooter!: string[];

  @Field(() => [String], {
    description: 'Articles in the issue that could not be loaded.',
  })
  missingArticles!: string[];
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

  @Field({
    description:
      'True when this publish made a new Mailchimp draft (the first time, or when the old draft was deleted or already sent); false when it updated the existing draft.',
  })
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
  @Field({
    description:
      'The issue title, also the subject line in Mailchimp. A blank title is refused.',
  })
  title!: string;

  @Field(() => GraphQLJSONObject, {
    nullable: true,
    description: `Optional. Left out: the template, i.e. the title as heading, one "Lorem ipsum" placeholder paragraph and the footer block. A document without blocks is refused.\n${NEWSLETTER_DOCUMENT_FORMAT}`,
  })
  document?: Record<string, unknown>;
}

@ArgsType()
export class UpdateNewsletterCampaignArgs {
  @Field()
  id!: string;

  @Field({
    nullable: true,
    description: 'New title. Left out or blank: the stored title stays.',
  })
  title?: string;

  @Field(() => GraphQLJSONObject, {
    nullable: true,
    description: `Optional. The whole new document: it replaces the stored one and blocks are not merged, so read the document first and send it back complete. Left out: the stored document stays, e.g. to only rename. A document without blocks is refused.\n${NEWSLETTER_DOCUMENT_FORMAT}`,
  })
  document?: Record<string, unknown>;
}
