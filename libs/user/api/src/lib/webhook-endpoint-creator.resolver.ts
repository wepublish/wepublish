import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { WebhookEndpoint } from '@wepublish/webhook/api';
import { UserDataloaderService } from './user-dataloader.service';
import { User } from './user.model';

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
}
