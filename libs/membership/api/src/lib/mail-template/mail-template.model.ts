import {
  Field,
  InputType,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { MailChannel, MailTemplateContext } from '@prisma/client';
import { MailTemplateStatus } from '@wepublish/mail/api';

registerEnumType(MailTemplateStatus, {
  name: 'MailTemplateStatus',
});

// Also used by the send models, which import this file for the registration.
registerEnumType(MailChannel, {
  name: 'MailChannel',
  description: 'Whether a send goes out as an email or as a printed letter.',
});

registerEnumType(MailTemplateContext, {
  name: 'MailTemplateContext',
  description: 'The mail type / context a template is written for.',
});

@ObjectType({
  description: 'What a template says on one channel.',
})
export class MailTemplateVariantModel {
  @Field()
  id!: string;

  @Field(() => MailChannel)
  channel!: MailChannel;

  @Field({
    description:
      "The email's subject line; for a letter the title its log entry carries.",
  })
  subject!: string;

  @Field()
  htmlContent!: string;

  @Field(() => String, {
    nullable: true,
    description: 'Plain-text alternative of an email. Unused for a letter.',
  })
  textContent?: string | null;

  @Field({
    description:
      'Letter only: the letter says what the email says. Its own subject and body are empty then; sends read the email version.',
  })
  sameAsMail!: boolean;

  @Field(() => String, {
    nullable: true,
    description:
      'Letter only: stationery the letter is set on; null means the default.',
  })
  letterLayoutId?: string | null;

  @Field(() => [String], {
    description:
      "This version's own documents, in their order. What a send carries is the template's `attachmentIds` for the channel: a letter that says what the email says takes the email's unless `ownAttachments` is set.",
  })
  attachmentIds!: string[];

  @Field({
    description:
      "Letter only, and only read with `sameAsMail`: the letter prints its own documents instead of the email's.",
  })
  ownAttachments!: boolean;
}

@ObjectType({
  description: 'A member plan whose communication flow sends a template.',
})
export class MailTemplateMemberPlanModel {
  @Field()
  id!: string;

  @Field()
  name!: string;
}

@ObjectType()
export class MailTemplateModel {
  @Field()
  id!: string;

  @Field()
  name!: string;

  @Field({ nullable: true })
  description?: string;

  @Field(() => MailTemplateContext, { nullable: true })
  context?: MailTemplateContext;

  // Declared here as a string, as it always was: left to the resolver alone,
  // the field would turn into the enum and its values change case on the wire
  // (`ok` → `Ok`).
  @Field()
  status!: string;

  // `channels`, `variants`, `subject`, `attachmentIds`, the table fields
  // (`letterLayoutName`, `memberPlans`, `attachmentNames`) and the deprecated
  // content fields are resolved by `MailTemplatesResolver`.
}

@ObjectType()
export class MailProviderModel {
  @Field()
  name!: string;
}

export const ATTACHMENT_IDS_DESCRIPTION =
  'Uploaded documents that go with every send of this version, in this order: attached to an email, printed after the pages of a letter. A Word document (.docx) is filled in with the same placeholders and converted to pdf, a pdf goes as it is.';

@InputType()
export class MailTemplateVariantInput {
  @Field(() => MailChannel)
  channel!: MailChannel;

  @Field()
  subject!: string;

  @Field()
  htmlContent!: string;

  @Field(() => String, { nullable: true })
  textContent?: string | null;

  @Field(() => Boolean, {
    nullable: true,
    description:
      'Letter only: take subject and body from the email version, which the template must have. The subject and body handed in are ignored.',
  })
  sameAsMail?: boolean | null;

  @Field(() => String, {
    nullable: true,
    description:
      'Letter only: id of the stationery (letterLayouts) the letter is printed on; null prints it on the default stationery. On update, left out keeps the stationery the letter has. Ignored for the email.',
  })
  letterLayoutId?: string | null;

  @Field(() => [String], {
    nullable: true,
    description: `${ATTACHMENT_IDS_DESCRIPTION} Left out, the version's documents stay as they are.`,
  })
  attachmentIds?: string[] | null;

  @Field(() => Boolean, {
    nullable: true,
    description:
      "Letter only, with `sameAsMail`: print the documents handed in here instead of the email's. Without it such a letter keeps none of its own.",
  })
  ownAttachments?: boolean | null;
}

@InputType()
export class MailTemplateInput {
  @Field()
  name!: string;

  @Field(() => String, {
    nullable: true,
    description:
      'Note for the team on what the template is for; never sent. On update, left out keeps it and null removes it.',
  })
  description?: string | null;

  @Field(() => MailTemplateContext, {
    nullable: true,
    description:
      'The mail type: which placeholders and sample data the template has and where it can be chosen. account and emailChange templates cannot have a letter version. On update, left out keeps it and null removes it.',
  })
  context?: MailTemplateContext | null;

  @Field(() => [MailTemplateVariantInput], {
    description:
      'The versions to write, one per channel. A version left out stays as it is; removing one is `deleteMailTemplateVariant`.',
  })
  variants!: MailTemplateVariantInput[];
}

// Named for the send page, which had it first; the template preview shares it.
@ObjectType()
export class MailSendPreviewAttachment {
  @Field({ description: 'The name the pdf is attached under.' })
  filename!: string;

  @Field({
    description:
      'The document filled in for the recipient, as pdf, base64 encoded, exactly as the mail carries it.',
  })
  pdf!: string;
}

@ObjectType()
export class MailTemplatePreviewModel {
  @Field()
  subject!: string;

  @Field()
  html!: string;

  @Field({ nullable: true })
  text?: string;

  @Field(() => [MailSendPreviewAttachment], {
    description: "The draft's attachments, in their order.",
  })
  attachments!: MailSendPreviewAttachment[];
}

@ObjectType()
export class MailTemplateLetterPreviewModel {
  @Field({ description: 'The rendered letter as a base64 encoded pdf.' })
  pdf!: string;
}

@ObjectType()
export class MailTemplateSubscriptionOption {
  @Field()
  id!: string;

  @Field()
  label!: string;
}

@InputType()
export class MailTemplatePreviewInput {
  @Field({ description: 'Mail type / context id, e.g. "renewal".' })
  contextId!: string;

  @Field({
    nullable: true,
    description: 'Subscription to take sample data from.',
  })
  subscriptionId?: string;

  @Field()
  subject!: string;

  @Field()
  htmlContent!: string;

  @Field({ nullable: true })
  textContent?: string;

  @Field(() => String, {
    nullable: true,
    description:
      'Stationery to show a letter preview on; null for the default.',
  })
  letterLayoutId?: string | null;

  @Field(() => [String], {
    nullable: true,
    description:
      'Documents chosen on the draft, possibly not saved yet: attached to the email, printed after the letter.',
  })
  attachmentIds?: string[] | null;
}

@InputType()
export class SendTestMailTemplateInput {
  @Field()
  contextId!: string;

  @Field({ nullable: true })
  subscriptionId?: string;

  @Field()
  subject!: string;

  @Field()
  htmlContent!: string;

  @Field({ nullable: true })
  textContent?: string;

  @Field(() => [String], {
    nullable: true,
    description: 'Attachments chosen on the draft, possibly not saved yet.',
  })
  attachmentIds?: string[] | null;
}
