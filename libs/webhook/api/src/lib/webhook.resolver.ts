import { ForbiddenException } from '@nestjs/common';
import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { AuditLogAction } from '@prisma/client';
import { AuditLogged } from '@wepublish/audit-log/api';
import {
  assertNotImpersonating,
  AuthSession,
  AuthSessionType,
  CurrentUser,
} from '@wepublish/authentication/api';
import { Feature } from '@wepublish/features/api';
import { CanGetWebhooks, CanManageWebhooks } from '@wepublish/permissions';
import { Permissions, permissionsOf } from '@wepublish/permissions/api';
import { WebhookActor, WebhookAdminService } from './webhook-admin.service';
import {
  CreateWebhookEndpointArgs,
  PaginatedWebhookDeliveries,
  UpdateWebhookEndpointArgs,
  WebhookConnection,
  WebhookDelivery,
  WebhookDeliveryListArgs,
  WebhookEndpoint,
  WebhookEndpointWithSecret,
  WebhookEventSample,
  WebhookEventSamplesArgs,
  WebhookEventTypeInfo,
} from './webhook.model';

/**
 * An endpoint sends on behalf of a user. A signed-in user is that user; an
 * API key acts for the user who created it and is limited to its own
 * permissions. A legacy token stands for nobody.
 */
const actorOf = (session: AuthSession | undefined): WebhookActor => {
  if (session?.type === AuthSessionType.User) {
    return {
      userId: session.user.id,
      apiTokenId: null,
      permissions: permissionsOf(session),
    };
  }

  if (session?.type === AuthSessionType.ApiToken) {
    return {
      userId: session.createdBy.id,
      apiTokenId: session.id,
      permissions: session.permissions,
    };
  }

  throw new ForbiddenException(
    'Webhook endpoints are managed by a signed-in user or with an API key.'
  );
};

@Feature('webhooks')
@Resolver(() => WebhookEndpoint)
export class WebhookResolver {
  constructor(private service: WebhookAdminService) {}

  @Permissions(CanGetWebhooks)
  @Query(() => [WebhookEventTypeInfo], {
    description: `Every event a webhook can carry, with an example, and whether you may subscribe an endpoint to it.`,
  })
  public webhookEventTypes(@CurrentUser() session: AuthSession | undefined) {
    return this.service.eventTypes(actorOf(session));
  }

  @Permissions(CanGetWebhooks)
  @Query(() => [WebhookEndpoint], {
    description: `All webhook endpoints, newest first. Secrets are never included.`,
  })
  public webhookEndpoints() {
    return this.service.endpoints();
  }

  @Permissions(CanGetWebhooks)
  @Query(() => WebhookEndpoint)
  public webhookEndpoint(@Args('id') id: string) {
    return this.service.endpoint(id);
  }

  @Permissions(CanGetWebhooks)
  @Query(() => PaginatedWebhookDeliveries, {
    description: `The delivery log, newest first. It goes back as far as deliveries are kept (30 days by default).`,
  })
  public webhookDeliveries(@Args() args: WebhookDeliveryListArgs) {
    return this.service.deliveries(args);
  }

  @Permissions(CanGetWebhooks)
  @Query(() => WebhookDelivery)
  public webhookDelivery(@Args('id') id: string) {
    return this.service.delivery(id);
  }

  @Permissions(CanGetWebhooks)
  @Query(() => WebhookConnection, {
    description: `Answers only on a We.Publish API with webhooks switched on, to a caller who may read them: the check an integration makes before it stores an API key.`,
  })
  public webhookConnection(
    @CurrentUser() session: AuthSession | undefined
  ): WebhookConnection {
    return {
      instanceName: this.service.instanceName(),
      keyName:
        session?.type === AuthSessionType.ApiToken ? session.name : null,
    };
  }

  @Permissions(CanGetWebhooks)
  @Query(() => [WebhookEventSample], {
    description: `Up to three recent messages of a type, as an endpoint of yours would receive them, or the catalogue's example while none is in the delivery log.`,
  })
  public webhookEventSamples(
    @Args() { type, includePersonalData }: WebhookEventSamplesArgs,
    @CurrentUser() session: AuthSession | undefined
  ) {
    return this.service.eventSamples(
      type,
      includePersonalData ?? false,
      actorOf(session)
    );
  }

  @Permissions(CanManageWebhooks)
  @Mutation(() => WebhookEndpointWithSecret, {
    description: `Creates an endpoint that sends what you may read, and returns its signing secret. The secret is shown once.`,
  })
  public createWebhookEndpoint(
    @Args() args: CreateWebhookEndpointArgs,
    @CurrentUser() session: AuthSession | undefined
  ) {
    assertNotImpersonating(session);

    return this.service.createEndpoint(args, actorOf(session));
  }

  @Permissions(CanManageWebhooks)
  @Mutation(() => WebhookEndpoint, {
    description: `Changes an endpoint. It keeps sending on behalf of its creator; you can only add event types you may read yourself. Whether it gets personal data is fixed when it is created.`,
  })
  public updateWebhookEndpoint(
    @Args() { id, ...changes }: UpdateWebhookEndpointArgs,
    @CurrentUser() session: AuthSession | undefined
  ) {
    assertNotImpersonating(session);

    return this.service.updateEndpoint(id, changes, actorOf(session));
  }

  @Permissions(CanManageWebhooks)
  @Mutation(() => WebhookEndpoint, {
    description: `Deletes an endpoint. Its deliveries stay in the log until they are as old as the retention.`,
  })
  public deleteWebhookEndpoint(@Args('id') id: string) {
    return this.service.deleteEndpoint(id);
  }

  @Permissions(CanManageWebhooks)
  @AuditLogged({ action: AuditLogAction.update, entity: 'WebhookEndpoint' })
  @Mutation(() => WebhookEndpoint, {
    description: `Stops sending. What happens while the endpoint is paused is not kept for it.`,
  })
  public pauseWebhookEndpoint(@Args('id') id: string) {
    return this.service.pauseEndpoint(id);
  }

  @Permissions(CanManageWebhooks)
  @Mutation(() => WebhookEndpoint, {
    description: `Switches a paused or switched-off endpoint on again.`,
  })
  public resumeWebhookEndpoint(@Args('id') id: string) {
    return this.service.resumeEndpoint(id);
  }

  @Permissions(CanManageWebhooks)
  @AuditLogged({
    action: AuditLogAction.update,
    entity: 'WebhookEndpointSecret',
  })
  @Mutation(() => WebhookEndpointWithSecret, {
    description: `Replaces the signing secret and returns the new one, once. Messages are signed with both for 24 hours.`,
  })
  public rotateWebhookEndpointSecret(
    @Args('id') id: string,
    @CurrentUser() session: AuthSession | undefined
  ) {
    assertNotImpersonating(session);

    return this.service.rotateSecret(id);
  }

  @Permissions(CanManageWebhooks)
  @AuditLogged({ action: AuditLogAction.other, entity: 'WebhookEndpoint' })
  @Mutation(() => WebhookDelivery, {
    description: `Sends the example of one of the endpoint's event types to it. The receiver gets it like any message; the ids in it do not exist.`,
  })
  public sendWebhookTestEvent(
    @Args('id') id: string,
    @Args('eventType') eventType: string
  ) {
    return this.service.sendTestEvent(id, eventType);
  }

  @Permissions(CanManageWebhooks)
  @AuditLogged({ action: AuditLogAction.other, entity: 'WebhookDelivery' })
  @Mutation(() => WebhookDelivery, {
    description: `Sends a delivery again, with the same message id.`,
  })
  public redeliverWebhookDelivery(@Args('id') id: string) {
    return this.service.redeliver(id);
  }

  @Permissions(CanManageWebhooks)
  @AuditLogged({ action: AuditLogAction.other, entity: 'WebhookEndpoint' })
  @Mutation(() => Int, {
    description: `Sends every failed delivery of an endpoint created since the given moment again. Returns how many.`,
  })
  public redeliverFailedWebhookDeliveries(
    @Args('id') id: string,
    @Args('since') since: Date
  ) {
    return this.service.redeliverFailed(id, since);
  }
}
