import { BullModule } from '@nestjs/bullmq';
import { DynamicModule, Module } from '@nestjs/common';
import { NEWSLETTER_QUEUE_STATUS } from '@wepublish/health';
import { ImageModule } from '@wepublish/image/api';
import { PrismaModule } from '@wepublish/nest-modules';
import { SettingModule } from '@wepublish/settings/api';
import { NewsletterCampaignResolver } from './newsletter-campaign.resolver';
import { NewsletterCampaignService } from './newsletter-campaign.service';
import { NewsletterMailchimpService } from './newsletter-mailchimp.service';
import { NewsletterMergeService } from './newsletter-merge.service';
import { NewsletterRenderService } from './newsletter-render.service';
import { NewsletterHitService } from './public/newsletter-hit.service';
import { NewsletterPublicController } from './public/newsletter-public.controller';
import { NewsletterPublicResolver } from './public/newsletter-public.resolver';
import { NewsletterUnsubscribeService } from './public/newsletter-unsubscribe.service';
import { newsletterProcessors } from './queue/newsletter-processors';
import { readNewsletterQueueConfig } from './queue/newsletter-queue.config';
import {
  NEWSLETTER_JOB_OPTIONS,
  NEWSLETTER_QUEUE_CONFIG,
  NEWSLETTER_QUEUES,
} from './queue/newsletter-queue.constants';
import { NewsletterQueues } from './queue/newsletter-queues';
import { NewsletterRelayEventsService } from './relay/newsletter-relay-events.service';
import { NewsletterWebhookController } from './relay/newsletter-webhook.controller';
import { NewsletterSenderResolver } from './sender/newsletter-sender.resolver';
import { NewsletterSenderService } from './sender/newsletter-sender.service';
import { NewsletterMailService } from './send/newsletter-mail.service';
import { NewsletterAudienceService } from './send/newsletter-audience.service';
import { NewsletterTrackingService } from './tracking/newsletter-tracking.service';
import { NewsletterRetentionService } from './analytics/newsletter-retention.service';
import { NewsletterStatsResolver } from './analytics/newsletter-stats.resolver';
import { NewsletterStatsService } from './analytics/newsletter-stats.service';
import { NewsletterPrepareService } from './send/newsletter-prepare.service';
import { NewsletterSendResolver } from './send/newsletter-send.resolver';
import { NewsletterSendService } from './send/newsletter-send.service';
import { NewsletterTestSendService } from './send/newsletter-test-send.service';
import { NewsletterSnapshotService } from './send/newsletter-snapshot.service';
import { NewsletterTransport } from './send/newsletter-transport.service';
import { newsletterTokenProviders } from './tokens/newsletter-tokens.provider';

@Module({
  imports: [PrismaModule, ImageModule, SettingModule],
  controllers: [NewsletterPublicController, NewsletterWebhookController],
  providers: [
    ...newsletterTokenProviders,
    NewsletterCampaignResolver,
    NewsletterCampaignService,
    NewsletterMailchimpService,
    NewsletterMergeService,
    NewsletterRenderService,
    NewsletterSnapshotService,
    NewsletterUnsubscribeService,
    NewsletterHitService,
    NewsletterPublicResolver,
    NewsletterQueues,
    NewsletterSendService,
    NewsletterAudienceService,
    NewsletterSenderService,
    NewsletterSenderResolver,
    NewsletterSendResolver,
    NewsletterRelayEventsService,
    NewsletterTrackingService,
    NewsletterStatsService,
    NewsletterStatsResolver,
    NewsletterRetentionService,
  ],
})
export class NewsletterModule {
  /**
   * The SMTP channel's queues and workers exist only with
   * `NEWSLETTER_QUEUE_REDIS_URL` (D11); without it the API boots and every
   * send refuses. A half configuration stops the boot.
   */
  static register(
    env: Record<string, string | undefined> = process.env
  ): DynamicModule {
    const config = readNewsletterQueueConfig(env);

    if (!config) {
      return {
        module: NewsletterModule,
        providers: [{ provide: NEWSLETTER_QUEUE_CONFIG, useValue: null }],
      };
    }

    return {
      module: NewsletterModule,
      // Only for the queue status, which /health reads (HealthModule).
      global: true,
      exports: [NEWSLETTER_QUEUE_STATUS],
      imports: [
        BullModule.forRoot({
          connection: { url: config.url },
          prefix: config.prefix,
          defaultJobOptions: NEWSLETTER_JOB_OPTIONS,
        }),
        BullModule.registerQueue(...NEWSLETTER_QUEUES.map(name => ({ name }))),
      ],
      providers: [
        { provide: NEWSLETTER_QUEUE_CONFIG, useValue: config },
        { provide: NEWSLETTER_QUEUE_STATUS, useExisting: NewsletterQueues },
        NewsletterPrepareService,
        NewsletterMailService,
        NewsletterTransport,
        NewsletterTestSendService,
        ...newsletterProcessors(config),
      ],
    };
  }
}
