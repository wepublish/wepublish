import {
  Args,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import { Feature } from '@wepublish/features/api';
import { Image, ImageDataloaderService } from '@wepublish/image/api';
import { imagesIn } from '@wepublish/newsletter/email';
import {
  CanCreateNewsletterCampaign,
  CanDeleteNewsletterCampaign,
  CanGetNewsletterCampaigns,
  CanPublishNewsletterCampaign,
  CanUpdateNewsletterCampaign,
} from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';
import {
  CreateNewsletterCampaignArgs,
  NewsletterCampaign,
  NewsletterMergeFields,
  NewsletterPublishResult,
  NewsletterReport,
  UpdateNewsletterCampaignArgs,
} from './newsletter-campaign.model';
import { NewsletterCampaignService } from './newsletter-campaign.service';
import { NewsletterMailchimpService } from './newsletter-mailchimp.service';

@Feature('newsletter-editor')
@Resolver(() => NewsletterCampaign)
export class NewsletterCampaignResolver {
  constructor(
    private campaigns: NewsletterCampaignService,
    private mailchimp: NewsletterMailchimpService,
    private imageLoader: ImageDataloaderService
  ) {}

  @Permissions(CanGetNewsletterCampaigns)
  @Query(() => [NewsletterCampaign], {
    description:
      'The issues written in the editor, last changed first, at most 200. Archived ones only with includeArchived.',
  })
  newsletterCampaigns(
    @Args('includeArchived', { defaultValue: false }) includeArchived: boolean
  ) {
    return this.campaigns.list(includeArchived);
  }

  @Permissions(CanGetNewsletterCampaigns)
  @Query(() => NewsletterCampaign)
  newsletterCampaign(@Args('id') id: string) {
    return this.campaigns.get(id);
  }

  @Permissions(CanGetNewsletterCampaigns)
  @Query(() => String, {
    description: 'The stored issue rendered as the HTML Mailchimp receives.',
  })
  newsletterCampaignPreview(@Args('id') id: string) {
    return this.campaigns.preview(id);
  }

  @Permissions(CanGetNewsletterCampaigns)
  @Query(() => NewsletterReport, {
    description:
      'Checks the stored issue before sending: its size and missing parts. Not opens or clicks.',
  })
  newsletterCampaignReport(@Args('id') id: string) {
    return this.campaigns.report(id);
  }

  @Permissions(CanGetNewsletterCampaigns)
  @Query(() => NewsletterMergeFields)
  newsletterMergeFields() {
    return this.mailchimp.mergeFields();
  }

  @Permissions(CanCreateNewsletterCampaign)
  @Mutation(() => NewsletterCampaign)
  createNewsletterCampaign(
    @Args() { title, document }: CreateNewsletterCampaignArgs
  ) {
    return this.campaigns.create(title, document);
  }

  @Permissions(CanCreateNewsletterCampaign)
  @Mutation(() => NewsletterCampaign, {
    description:
      "A new campaign with the given one's document. The Mailchimp draft is not copied.",
  })
  duplicateNewsletterCampaign(@Args('id') id: string) {
    return this.campaigns.duplicate(id);
  }

  @Permissions(CanUpdateNewsletterCampaign)
  @Mutation(() => NewsletterCampaign)
  updateNewsletterCampaign(
    @Args() { id, title, document }: UpdateNewsletterCampaignArgs
  ) {
    return this.campaigns.update(id, title, document);
  }

  @Permissions(CanDeleteNewsletterCampaign)
  @Mutation(() => NewsletterCampaign, {
    description:
      'Hides the campaign from the default list. Campaigns are never deleted.',
  })
  archiveNewsletterCampaign(@Args('id') id: string) {
    return this.campaigns.archive(id);
  }

  @Permissions(CanDeleteNewsletterCampaign)
  @Mutation(() => NewsletterCampaign)
  unarchiveNewsletterCampaign(@Args('id') id: string) {
    return this.campaigns.unarchive(id);
  }

  @Permissions(CanPublishNewsletterCampaign)
  @Mutation(() => NewsletterPublishResult, {
    description:
      'Saves the stored issue as a draft in Mailchimp. Never sends it: that is done in Mailchimp.',
  })
  publishNewsletterCampaign(@Args('id') id: string) {
    return this.campaigns.publish(id);
  }

  @ResolveField(() => [Image])
  async images(@Parent() { document }: NewsletterCampaign) {
    const images = await this.imageLoader.loadMany(
      imagesIn(document).map(({ id }) => id)
    );

    return images.filter(image => image && !(image instanceof Error));
  }
}
