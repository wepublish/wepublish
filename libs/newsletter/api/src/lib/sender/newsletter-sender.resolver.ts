import { Inject } from '@nestjs/common';
import {
  Args,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { SettingNewsletterSender } from '@prisma/client';
import { Feature } from '@wepublish/features/api';
import {
  CanCreateMailProviderSettings,
  CanGetMailProviderSettings,
  CanGetNewsletterCampaigns,
  CanUpdateMailProviderSettings,
} from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';
import { NewsletterQueues } from '../queue/newsletter-queues';
import { NEWSLETTER_HOST_URL } from '../tokens/newsletter-tokens.provider';
import {
  NewsletterSender,
  NewsletterSenderInput,
} from './newsletter-sender.model';
import { NewsletterSenderService } from './newsletter-sender.service';

/**
 * The sender integration and whether the SMTP channel can be used. The
 * sender is mail infrastructure, so it takes the mail provider's permissions.
 */
@Feature('newsletter-smtp')
@Resolver(() => NewsletterSender)
export class NewsletterSenderResolver {
  constructor(
    private senders: NewsletterSenderService,
    private queues: NewsletterQueues,
    @Inject(NEWSLETTER_HOST_URL) private hostUrl: string
  ) {}

  @Permissions(CanGetNewsletterCampaigns)
  @Query(() => Boolean, {
    description:
      'Whether campaigns can be sent over SMTP: the queue is configured and a sender exists.',
  })
  async newsletterSmtpAvailable(): Promise<boolean> {
    return this.queues.available && !!(await this.senders.get());
  }

  @Permissions(CanGetMailProviderSettings)
  @Query(() => NewsletterSender, { nullable: true })
  newsletterSender() {
    return this.senders.get();
  }

  @Permissions(CanCreateMailProviderSettings)
  @Mutation(() => NewsletterSender)
  createNewsletterSender(@Args('input') input: NewsletterSenderInput) {
    return this.senders.create(input);
  }

  @Permissions(CanUpdateMailProviderSettings)
  @Mutation(() => NewsletterSender)
  updateNewsletterSender(
    @Args('id') id: string,
    @Args('input') input: NewsletterSenderInput
  ) {
    return this.senders.update(id, input);
  }

  @ResolveField(() => Boolean)
  isSmtpPasswordSet(@Parent() sender: SettingNewsletterSender) {
    return !!sender.smtpPassword;
  }

  @ResolveField(() => Boolean)
  isWebhookSecretSet(@Parent() sender: SettingNewsletterSender) {
    return !!sender.webhookSecret;
  }

  @ResolveField(() => String, {
    description:
      'The URL to register as the relay webhook; append the webhook secret after key=.',
  })
  webhookUrl(@Parent() sender: SettingNewsletterSender) {
    return `${this.hostUrl}/newsletter-webhooks/${sender.id}?key=`;
  }
}
