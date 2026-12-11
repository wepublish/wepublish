import { Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { CanManageWebhooks } from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';
import { WebhookAdminService, WebhookEndpoint } from '@wepublish/webhook/api';
import { UserDataloaderService } from './user-dataloader.service';
import { User } from './user.model';

const present = <Loaded>(user: Loaded | Error | null): user is Loaded =>
  !!user && !(user instanceof Error);

/**
 * Lives here, not with the endpoint: the webhook lib is below this one and
 * cannot name the `User` type.
 */
@Resolver(() => WebhookEndpoint)
export class WebhookEndpointCreatorResolver {
  constructor(private dataloader: UserDataloaderService) {}

  @ResolveField(() => User, {
    nullable: true,
    description: `The user the endpoint sends on behalf of. Null once that user is deleted.`,
  })
  public createdBy(@Parent() endpoint: WebhookEndpoint) {
    if (!endpoint.createdById) {
      return null;
    }

    return this.dataloader.load(endpoint.createdById);
  }

  @ResolveField(() => [User], {
    description: `The users who get a mail, besides the creator, when the endpoint is paused or switched off.`,
  })
  public async notifyUsers(@Parent() endpoint: WebhookEndpoint) {
    return (await this.dataloader.loadMany(endpoint.notifyUserIds)).filter(
      present
    );
  }
}

@Resolver()
export class WebhookNotifiableUsersResolver {
  constructor(
    private dataloader: UserDataloaderService,
    private webhooks: WebhookAdminService
  ) {}

  @Permissions(CanManageWebhooks)
  @Query(() => [User], {
    description: `The users who can be chosen to get a mail when a webhook endpoint is paused or switched off: active, and permitted to see webhooks.`,
  })
  public async webhookNotifiableUsers() {
    return (
      await this.dataloader.loadMany(await this.webhooks.notifiableUserIds())
    ).filter(present);
  }
}
