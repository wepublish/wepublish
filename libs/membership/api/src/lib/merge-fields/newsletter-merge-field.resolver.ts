import { ForbiddenException } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
  Authenticated,
  AuthSession,
  CurrentUser,
} from '@wepublish/authentication/api';
import {
  CanGetMailchimpSyncSettings,
  CanGetNewsletterCampaigns,
  CanUpdateMailchimpSyncSettings,
} from '@wepublish/permissions';
import {
  hasPermission,
  permissionsOf,
  Permissions,
} from '@wepublish/permissions/api';
import {
  CreateNewsletterMergeFieldDefinitionInput,
  NewsletterMergeFieldDefinition,
  UpdateNewsletterMergeFieldDefinitionInput,
} from './newsletter-merge-field.model';
import { NewsletterMergeFieldService } from './newsletter-merge-field.service';

/**
 * The sync integration and the newsletter editor both read the definitions,
 * so either permission lets someone read them. `@Permissions` asks for every
 * permission it is given, so "either of two" is checked here.
 *
 * Not behind a feature: the Mailchimp sync reads them without one.
 */
const READ_BY = [CanGetMailchimpSyncSettings, CanGetNewsletterCampaigns];

@Resolver(() => NewsletterMergeFieldDefinition)
export class NewsletterMergeFieldResolver {
  constructor(private fields: NewsletterMergeFieldService) {}

  @Authenticated()
  @Query(() => [NewsletterMergeFieldDefinition], {
    description:
      'The merge-field definitions, in their order. Needs the permission to see the Mailchimp sync or newsletters.',
  })
  async newsletterMergeFieldDefinitions(@CurrentUser() session: AuthSession) {
    const granted = permissionsOf(session);

    if (!READ_BY.some(permission => hasPermission(permission, granted))) {
      throw new ForbiddenException(
        'Merge fields need the permission to see the Mailchimp sync or newsletters.'
      );
    }

    return this.fields.list();
  }

  @Permissions(CanUpdateMailchimpSyncSettings)
  @Mutation(() => NewsletterMergeFieldDefinition, {
    description: 'Adds a merge field after the last one.',
  })
  createNewsletterMergeFieldDefinition(
    @Args('input') input: CreateNewsletterMergeFieldDefinitionInput
  ) {
    return this.fields.create(input);
  }

  @Permissions(CanUpdateMailchimpSyncSettings)
  @Mutation(() => NewsletterMergeFieldDefinition)
  updateNewsletterMergeFieldDefinition(
    @Args('id') id: string,
    @Args('input') input: UpdateNewsletterMergeFieldDefinitionInput
  ) {
    return this.fields.update(id, input);
  }

  @Permissions(CanUpdateMailchimpSyncSettings)
  @Mutation(() => NewsletterMergeFieldDefinition)
  deleteNewsletterMergeFieldDefinition(@Args('id') id: string) {
    return this.fields.delete(id);
  }
}
