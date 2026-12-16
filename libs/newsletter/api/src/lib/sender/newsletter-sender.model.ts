import {
  Field,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { NewsletterSmtpTls } from '@prisma/client';

registerEnumType(NewsletterSmtpTls, {
  name: 'NewsletterSmtpTls',
  description:
    'starttls (port 587, Brevo) or implicit TLS (port 465). Never plaintext.',
});

@ObjectType({
  description:
    'The sender of the newsletter over SMTP (§6.4): the relay login, From and the list footer values. One per medium. Secrets are never returned.',
})
export class NewsletterSender {
  @Field()
  id!: string;

  @Field()
  createdAt!: Date;

  @Field()
  modifiedAt!: Date;

  @Field({ nullable: true })
  name?: string;

  @Field()
  smtpHost!: string;

  @Field(() => Int)
  smtpPort!: number;

  @Field(() => NewsletterSmtpTls)
  smtpTls!: NewsletterSmtpTls;

  @Field({ nullable: true })
  smtpUser?: string;

  @Field()
  fromName!: string;

  @Field()
  fromAddress!: string;

  @Field({ nullable: true })
  replyToAddress?: string;

  @Field({ description: 'LIST:COMPANY' })
  organisationName!: string;

  @Field({
    description: 'LIST:ADDRESS and LIST:ADDRESSLINE, one line per line',
  })
  postalAddress!: string;

  @Field({ nullable: true, description: 'LIST:PHONE' })
  phone?: string;

  @Field({
    nullable: true,
    description:
      'The origin of the tracking and unsubscribe endpoints; HOST_URL when empty.',
  })
  trackingBaseUrl?: string;

  @Field()
  relay!: string;

  @Field({ nullable: true })
  lastWebhookAt?: Date;
}

@InputType()
export class NewsletterSenderInput {
  @Field(() => String, { nullable: true })
  name?: string | null;

  @Field()
  smtpHost!: string;

  @Field(() => Int)
  smtpPort!: number;

  @Field(() => NewsletterSmtpTls)
  smtpTls!: NewsletterSmtpTls;

  @Field(() => String, { nullable: true })
  smtpUser?: string | null;

  @Field(() => String, {
    nullable: true,
    description: 'Empty keeps the stored password, null clears it.',
  })
  smtpPassword?: string | null;

  @Field()
  fromName!: string;

  @Field()
  fromAddress!: string;

  @Field(() => String, { nullable: true })
  replyToAddress?: string | null;

  @Field()
  organisationName!: string;

  @Field()
  postalAddress!: string;

  @Field(() => String, { nullable: true })
  phone?: string | null;

  @Field(() => String, { nullable: true })
  trackingBaseUrl?: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'The key the relay webhook URL carries. Empty keeps it, null clears it.',
  })
  webhookSecret?: string | null;
}
