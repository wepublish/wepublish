import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  Args,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import {
  NewsletterCampaign as NewsletterCampaignRow,
  NewsletterDeliveryState,
  PrismaClient,
} from '@prisma/client';
import {
  actorOf,
  AuthSession,
  CurrentUser,
} from '@wepublish/authentication/api';
import { Feature } from '@wepublish/features/api';
import {
  CanGetNewsletterCampaigns,
  CanGetUser,
  CanSendNewsletterCampaign,
} from '@wepublish/permissions';
import {
  hasPermission,
  permissionsOf,
  Permissions,
} from '@wepublish/permissions/api';
import { NewsletterCampaign } from '../newsletter-campaign.model';
import { NewsletterCampaignService } from '../newsletter-campaign.service';
import { NEWSLETTER_QUEUE_CONFIG } from '../queue/newsletter-queue.constants';
import { NewsletterQueueConfig } from '../queue/newsletter-queue.config';
import { NewsletterQueues } from '../queue/newsletter-queues';
import { NewsletterSenderService } from '../sender/newsletter-sender.service';
import { NewsletterAudienceService } from './newsletter-audience.service';
import {
  NewsletterDeliveryCounts,
  NewsletterSendEstimate,
  ScheduleNewsletterCampaignInput,
} from './newsletter-send.model';
import {
  NewsletterSendAlert,
  NewsletterSendService,
} from './newsletter-send.service';
import { NewsletterTestSendService } from './newsletter-test-send.service';

const NO_ROWS = (): NewsletterDeliveryCounts => ({
  pending: 0,
  sending: 0,
  sent: 0,
  failed: 0,
  skipped: 0,
  unknown: 0,
  total: 0,
});

/**
 * The send over SMTP (§6.4): test mails, schedule, pause, resume, cancel,
 * and what the editor shows of a send. Every mutation refuses while the
 * channel is not available (no queue or no sender).
 */
@Feature('newsletter-smtp')
@Resolver(() => NewsletterCampaign)
export class NewsletterSendResolver {
  constructor(
    private prisma: PrismaClient,
    private campaigns: NewsletterCampaignService,
    private sends: NewsletterSendService,
    private senders: NewsletterSenderService,
    private queues: NewsletterQueues,
    private audience: NewsletterAudienceService,
    @Optional() private tests?: NewsletterTestSendService,
    @Optional()
    @Inject(NEWSLETTER_QUEUE_CONFIG)
    private config?: NewsletterQueueConfig | null
  ) {}

  private async assertAvailable() {
    if (!this.queues.available || !(await this.senders.get())) {
      throw new ServiceUnavailableException(
        'Der Versand über SMTP ist nicht eingerichtet.'
      );
    }
  }

  /** For the send dialog: walks the whole list, so only on opening it. */
  @Permissions(CanGetNewsletterCampaigns)
  @Query(() => NewsletterSendEstimate, {
    description:
      'Who a send of the campaign would reach now, and how long it takes at the relay rate.',
  })
  async newsletterSendEstimate(
    @Args('id') id: string
  ): Promise<NewsletterSendEstimate> {
    await this.assertAvailable();

    const campaign = await this.campaigns.get(id);

    if (!campaign.listId) {
      throw new BadRequestException('Bitte zuerst eine Liste wählen.');
    }

    const [{ recipients, skipped }, queuedAhead] = await Promise.all([
      this.audience.count(campaign.listId),
      this.audience.queuedAhead(id),
    ]);

    return {
      recipients,
      skipped,
      queuedAhead,
      ratePerHour: this.config?.ratePerHour ?? 0,
    };
  }

  @Permissions(CanSendNewsletterCampaign)
  @Mutation(() => NewsletterCampaign)
  async scheduleNewsletterCampaign(
    @Args('id') id: string,
    @Args('input') input: ScheduleNewsletterCampaignInput,
    @CurrentUser() session: AuthSession
  ) {
    await this.assertAvailable();
    await this.sends.schedule(id, input, actorOf(session).userId);

    return this.campaigns.get(id);
  }

  @Permissions(CanSendNewsletterCampaign)
  @Mutation(() => NewsletterCampaign)
  async pauseNewsletterCampaign(@Args('id') id: string) {
    await this.assertAvailable();
    await this.sends.pause(id);

    return this.campaigns.get(id);
  }

  @Permissions(CanSendNewsletterCampaign)
  @Mutation(() => NewsletterCampaign, {
    description: 'Continues a paused send; also the recovery for a sendAlert.',
  })
  async resumeNewsletterCampaign(@Args('id') id: string) {
    await this.assertAvailable();
    await this.sends.resume(id);

    return this.campaigns.get(id);
  }

  @Permissions(CanSendNewsletterCampaign)
  @Mutation(() => NewsletterCampaign, {
    description:
      'Before the start, the campaign can be scheduled again. After it, the cancel is final.',
  })
  async cancelNewsletterCampaign(@Args('id') id: string) {
    await this.assertAvailable();
    await this.sends.cancel(id);

    return this.campaigns.get(id);
  }

  /** With `asUserId` one reader's data is in the mail: that needs `CanGetUser` too. */
  @Permissions(CanSendNewsletterCampaign)
  @Mutation(() => [String], {
    description:
      'Sends the issue as a test to up to 10 addresses. Leaves no rows, carries no tracking. Answers the addresses it went to.',
  })
  async sendNewsletterTest(
    @Args('campaignId') campaignId: string,
    @Args({ name: 'emails', type: () => [String] }) emails: string[],
    @Args('asUserId', { type: () => String, nullable: true })
    asUserId: string | null,
    @CurrentUser() session: AuthSession
  ) {
    if (asUserId && !hasPermission(CanGetUser, permissionsOf(session))) {
      throw new ForbiddenException(
        'Ein Testversand als bestimmte Person braucht die Berechtigung, Personen zu sehen.'
      );
    }

    await this.assertAvailable();

    if (!this.tests) {
      throw new ServiceUnavailableException(
        'Der Versand über SMTP ist nicht eingerichtet.'
      );
    }

    return this.tests.send(campaignId, emails, asUserId);
  }

  @ResolveField(() => NewsletterSendAlert, { nullable: true })
  async sendAlert(@Parent() campaign: NewsletterCampaignRow) {
    if (campaign.sendStatus === null) {
      return null;
    }

    return this.sends.sendAlert(campaign);
  }

  @ResolveField(() => NewsletterDeliveryCounts)
  async deliveryCounts(
    @Parent() campaign: Pick<NewsletterCampaignRow, 'id' | 'sendStatus'>
  ): Promise<NewsletterDeliveryCounts> {
    const counts = NO_ROWS();

    if (campaign.sendStatus === null) {
      return counts;
    }

    const groups = await this.prisma.newsletterDelivery.groupBy({
      by: ['state'],
      where: { campaignId: campaign.id },
      _count: { _all: true },
    });

    for (const group of groups) {
      counts[group.state as NewsletterDeliveryState] = group._count._all;
      counts.total += group._count._all;
    }

    return counts;
  }
}
