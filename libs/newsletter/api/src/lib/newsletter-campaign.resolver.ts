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
import {
  LIST_LIMIT,
  NewsletterCampaignService,
} from './newsletter-campaign.service';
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
    description: `The issues written in the editor, last changed first: at most ${LIST_LIMIT}, with no paging, so older ones are left out. Archived ones only with includeArchived.`,
  })
  newsletterCampaigns(
    @Args('includeArchived', { defaultValue: false }) includeArchived: boolean
  ) {
    return this.campaigns.list(includeArchived);
  }

  @Permissions(CanGetNewsletterCampaigns)
  @Query(() => NewsletterCampaign, {
    description:
      'One issue with its document, by id from newsletterCampaigns. An unknown id is refused as not found.',
  })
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
  @Query(() => NewsletterMergeFields, {
    description:
      'What Mailchimp knows about subscribers, for *|TAG|* text and block conditions: fields are the merge fields of the audience (e.g. *|FNAME|*; system tags like *|UNSUB|* are not listed), interests the group categories with their group names. Mailchimp problems, e.g. no integration set up, are reported in error, not as a failed query.',
  })
  newsletterMergeFields() {
    return this.mailchimp.mergeFields();
  }

  @Permissions(CanCreateNewsletterCampaign)
  @Mutation(() => NewsletterCampaign, {
    description:
      'Creates an issue; it reaches Mailchimp only with publishNewsletterCampaign. Without document it starts from the template: the title as heading, one "Lorem ipsum" placeholder paragraph to replace, and the footer block. Keep the footer: it holds the unsubscribe link and the postal address Mailchimp requires, and publishing is refused without them.',
  })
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
  @Mutation(() => NewsletterCampaign, {
    description:
      'Changes the title, the document or both; a left-out argument keeps the stored value. Does not change the Mailchimp draft: publishNewsletterCampaign does.',
  })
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
  @Mutation(() => NewsletterCampaign, {
    description: 'Shows an archived campaign in the default list again.',
  })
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
