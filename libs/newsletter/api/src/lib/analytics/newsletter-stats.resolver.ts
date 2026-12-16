import { Args, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { NewsletterCampaign as NewsletterCampaignRow } from '@prisma/client';
import { Feature } from '@wepublish/features/api';
import { CanGetNewsletterCampaigns } from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';
import { NewsletterCampaign } from '../newsletter-campaign.model';
import { NewsletterCampaignService } from '../newsletter-campaign.service';
import {
  NewsletterCampaignStats,
  NewsletterStatsSummary,
} from './newsletter-stats.model';
import { NewsletterStatsService } from './newsletter-stats.service';

/**
 * The report of a send over SMTP (§6.9). `statsSummary` is a field resolver
 * and runs no guard (gotchas-api): it reveals no more than the campaign list
 * that carries it, which is behind `CanGetNewsletterCampaigns` already.
 */
@Feature('newsletter-smtp')
@Resolver(() => NewsletterCampaign)
export class NewsletterStatsResolver {
  constructor(
    private campaigns: NewsletterCampaignService,
    private stats: NewsletterStatsService
  ) {}

  @Permissions(CanGetNewsletterCampaigns)
  @Query(() => NewsletterCampaignStats, {
    description: 'Outcome, engagement and breakdowns of a send over SMTP.',
  })
  async newsletterCampaignStats(@Args('id') id: string) {
    await this.campaigns.get(id);

    return this.stats.report(id);
  }

  @ResolveField(() => NewsletterStatsSummary, {
    nullable: true,
    description: 'Null until the campaign is scheduled over SMTP.',
  })
  async statsSummary(
    @Parent() campaign: Pick<NewsletterCampaignRow, 'id' | 'sendStatus'>
  ) {
    if (campaign.sendStatus === null) {
      return null;
    }

    return this.stats.summary(campaign.id);
  }
}
