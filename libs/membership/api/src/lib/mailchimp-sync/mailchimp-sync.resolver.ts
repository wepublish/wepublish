import {
  Args,
  Field,
  Int,
  Mutation,
  ObjectType,
  Query,
  Resolver,
} from '@nestjs/graphql';
import { CanRunMailchimpSync } from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';
import { MailchimpSyncService } from './mailchimp-sync.service';
import { MailchimpAudienceWebhookService } from './mailchimp-audience-webhook.service';
import { GraphQLJSONObject } from 'graphql-type-json';

const CONFIG_ID_DESCRIPTION =
  'Id of the Mailchimp sync config, a sync provider setting; set up in the editor it is "mailchimp-sync". An unknown id is refused.';

@ObjectType({
  description:
    'The audience webhook the api registered at Mailchimp; the URL carries the secret.',
})
export class MailchimpAudienceWebhook {
  @Field()
  url!: string;

  @Field()
  webhookId!: string;

  @Field()
  registeredAt!: Date;
}

@ObjectType()
export class MailchimpSyncDryRunChange {
  @Field()
  email!: string;

  @Field()
  isNew!: boolean;

  @Field(() => GraphQLJSONObject)
  mergeFields!: Record<string, string>;

  @Field(() => GraphQLJSONObject)
  interests!: Record<string, boolean>;

  @Field(() => GraphQLJSONObject, { nullable: true })
  previousMergeFields?: Record<string, string> | null;

  @Field(() => GraphQLJSONObject, { nullable: true })
  previousInterests?: Record<string, boolean> | null;
}

@ObjectType()
export class MailchimpSyncDryRunResult {
  @Field(() => Int)
  updatedCount!: number;

  @Field(() => Int)
  skippedCount!: number;

  @Field(() => Int)
  totalUserCount!: number;

  @Field(() => [MailchimpSyncDryRunChange])
  changes!: MailchimpSyncDryRunChange[];
}

@ObjectType()
export class MailchimpList {
  @Field()
  id!: string;

  @Field()
  name!: string;

  @Field(() => Int)
  memberCount!: number;
}

@ObjectType()
export class MailchimpMergeField {
  @Field()
  tag!: string;

  @Field()
  name!: string;

  @Field()
  type!: string;
}

@ObjectType()
export class MailchimpInterestGroup {
  @Field()
  id!: string;

  @Field()
  name!: string;
}

@ObjectType()
export class MailchimpSyncErrorType {
  @Field()
  id!: string;

  @Field()
  createdAt!: Date;

  @Field()
  userId!: string;

  @Field()
  syncProviderId!: string;

  @Field()
  email!: string;

  @Field()
  errorMessage!: string;

  @Field(() => Int, { nullable: true })
  statusCode?: number | null;
}

@ObjectType()
export class MailchimpSyncErrorList {
  @Field(() => [MailchimpSyncErrorType])
  nodes!: MailchimpSyncErrorType[];

  @Field(() => Int)
  totalCount!: number;
}

@ObjectType()
export class MailchimpSyncProgressType {
  @Field()
  status!: string;

  @Field(() => Int)
  processed!: number;

  @Field(() => Int)
  total!: number;

  @Field(() => Int)
  updated!: number;

  @Field(() => Int)
  skipped!: number;

  @Field(() => Int)
  errors!: number;

  @Field()
  startedAt!: Date;

  @Field(() => Date, { nullable: true })
  finishedAt?: Date | null;

  @Field(() => String, { nullable: true })
  errorMessage?: string | null;
}

@Resolver()
export class MailchimpSyncResolver {
  constructor(
    private mailchimpSyncService: MailchimpSyncService,
    private audienceWebhookService: MailchimpAudienceWebhookService
  ) {}

  @Permissions(CanRunMailchimpSync)
  @Mutation(returns => MailchimpAudienceWebhook, {
    name: 'registerMailchimpAudienceWebhook',
    description:
      'Registers (or renews) the audience webhook at Mailchimp, so cleaned and unsubscribed members reach the email quality as they happen.',
  })
  async registerMailchimpAudienceWebhook(
    @Args('id', { description: CONFIG_ID_DESCRIPTION }) id: string
  ): Promise<MailchimpAudienceWebhook> {
    return this.audienceWebhookService.register(id);
  }

  @Permissions(CanRunMailchimpSync)
  @Query(returns => [MailchimpList], {
    name: 'mailchimpLists',
    description:
      'Fetches available Mailchimp lists/audiences for a sync config.',
  })
  async mailchimpLists(
    @Args('configId', { description: CONFIG_ID_DESCRIPTION }) configId: string
  ): Promise<MailchimpList[]> {
    return this.mailchimpSyncService.getMailchimpLists(configId);
  }

  @Permissions(CanRunMailchimpSync)
  @Query(returns => [MailchimpMergeField], {
    name: 'mailchimpMergeFields',
    description: 'Fetches available merge fields for a Mailchimp list.',
  })
  async mailchimpMergeFields(
    @Args('configId', { description: CONFIG_ID_DESCRIPTION }) configId: string,
    @Args('listId') listId: string
  ): Promise<MailchimpMergeField[]> {
    return this.mailchimpSyncService.getMailchimpMergeFields(configId, listId);
  }

  @Permissions(CanRunMailchimpSync)
  @Query(returns => [MailchimpInterestGroup], {
    name: 'mailchimpInterestGroups',
    description: 'Fetches available interest groups for a Mailchimp list.',
  })
  async mailchimpInterestGroups(
    @Args('configId', { description: CONFIG_ID_DESCRIPTION }) configId: string,
    @Args('listId') listId: string
  ): Promise<MailchimpInterestGroup[]> {
    return this.mailchimpSyncService.getMailchimpInterestCategories(
      configId,
      listId
    );
  }

  @Permissions(CanRunMailchimpSync)
  @Query(returns => MailchimpSyncProgressType, {
    name: 'mailchimpSyncProgress',
    nullable: true,
    description:
      'Progress of the last sync started with triggerMailchimpSync on this api instance; null if there was none since it started.',
  })
  async mailchimpSyncProgress(
    @Args('configId', { description: CONFIG_ID_DESCRIPTION }) configId: string
  ): Promise<MailchimpSyncProgressType | null> {
    return this.mailchimpSyncService.getSyncProgress(configId);
  }

  @Permissions(CanRunMailchimpSync)
  @Mutation(returns => Boolean, {
    name: 'triggerMailchimpSync',
    description:
      'Starts a Mailchimp sync of the config in the background and returns true at once; mailchimpSyncProgress shows how it goes. Refused when the config is switched off (enabled false) or a sync of it is already running.',
  })
  async triggerMailchimpSync(
    @Args('id', { description: CONFIG_ID_DESCRIPTION }) id: string
  ): Promise<boolean> {
    await this.mailchimpSyncService.startSyncInBackground(id);
    return true;
  }

  @Permissions(CanRunMailchimpSync)
  @Mutation(returns => MailchimpSyncDryRunResult, {
    name: 'dryRunMailchimpSync',
    description:
      'Simulates a mailchimp sync without making changes. Returns what would be updated. Refused when the config is switched off (enabled false).',
  })
  async dryRunMailchimpSync(
    @Args('id', { description: CONFIG_ID_DESCRIPTION }) id: string,
    @Args('limit', { nullable: true, type: () => Int }) limit?: number
  ): Promise<MailchimpSyncDryRunResult> {
    const result = await this.mailchimpSyncService.executeSyncById(
      id,
      true,
      limit
    );
    return (
      result ?? {
        updatedCount: 0,
        skippedCount: 0,
        totalUserCount: 0,
        changes: [],
      }
    );
  }

  @Permissions(CanRunMailchimpSync)
  @Query(returns => MailchimpSyncErrorList, {
    name: 'mailchimpSyncErrors',
    description: 'Returns sync errors for a given config.',
  })
  async mailchimpSyncErrors(
    @Args('configId', { description: CONFIG_ID_DESCRIPTION }) configId: string,
    @Args('take', { nullable: true, type: () => Int }) take?: number,
    @Args('skip', { nullable: true, type: () => Int }) skip?: number
  ): Promise<MailchimpSyncErrorList> {
    return this.mailchimpSyncService.getSyncErrors(
      configId,
      take ?? 20,
      skip ?? 0
    );
  }

  @Permissions(CanRunMailchimpSync)
  @Mutation(returns => Boolean, {
    name: 'deleteMailchimpSyncError',
    description: 'Deletes a single sync error so the contact will be retried.',
  })
  async deleteMailchimpSyncError(
    @Args('id', {
      description: 'Id of the sync error, from mailchimpSyncErrors.',
    })
    id: string
  ): Promise<boolean> {
    await this.mailchimpSyncService.deleteSyncError(id);
    return true;
  }

  @Permissions(CanRunMailchimpSync)
  @Mutation(returns => Boolean, {
    name: 'deleteAllMailchimpSyncErrors',
    description:
      'Deletes all sync errors for a config so all contacts will be retried.',
  })
  async deleteAllMailchimpSyncErrors(
    @Args('configId', { description: CONFIG_ID_DESCRIPTION }) configId: string
  ): Promise<boolean> {
    await this.mailchimpSyncService.deleteAllSyncErrors(configId);
    return true;
  }
}
