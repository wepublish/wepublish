import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  HttpCode,
  Injectable,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AuditLogAction } from '@prisma/client';
import { AuditLogService, describeActor } from '@wepublish/audit-log/api';
import { ApiTokenSession, Public } from '@wepublish/authentication/api';
import { Feature } from '@wepublish/features/api';
import { CanManageWebhooks } from '@wepublish/permissions';
import { z } from 'zod';
import { WebhookAdminService } from './webhook-admin.service';

export const WEBHOOK_SUBSCRIPTION_PATH = 'webhooks/subscriptions';

/**
 * Lets a request through only with a good API key, and puts the key's
 * session on it. The `api-token` passport strategy is registered by
 * `libs/api-token/api`, which depends on this lib: it is found by name.
 */
@Injectable()
export class WebhookApiKeyGuard extends AuthGuard('api-token') {}

const subscription = z.object({
  targetUrl: z.string().min(1),
  eventType: z.string().min(1),
  includePersonalData: z.boolean().optional(),
});

type AuditedCall = {
  mutation: string;
  action: AuditLogAction;
  recordId: string | null;
};

/**
 * REST Hooks: how software (Zapier first) registers and removes its own
 * endpoint with an API key. One event type per subscription, because that
 * is what a hook is; everything else about endpoints is in GraphQL.
 *
 * `@Permissions` and the audit interceptor only see GraphQL, so the right
 * to manage webhooks is checked and the audit entry written here.
 */
@Public()
@Feature('webhooks')
@UseGuards(WebhookApiKeyGuard)
@Controller(WEBHOOK_SUBSCRIPTION_PATH)
export class WebhookSubscriptionController {
  constructor(
    private service: WebhookAdminService,
    private audit: AuditLogService
  ) {}

  @Post()
  @HttpCode(201)
  async subscribe(
    @Body() body: unknown,
    @Req() request: { user: ApiTokenSession }
  ): Promise<{ id: string; secret: string }> {
    const key = this.managing(request.user);
    const parsed = subscription.safeParse(body);

    if (!parsed.success) {
      throw new BadRequestException(
        'Send { "targetUrl": string, "eventType": string, "includePersonalData"?: boolean }.'
      );
    }

    const { targetUrl, eventType, includePersonalData } = parsed.data;

    return this.audited(
      key,
      {
        mutation: `POST /${WEBHOOK_SUBSCRIPTION_PATH}`,
        action: AuditLogAction.create,
        recordId: null,
      },
      async () => {
        const { endpoint, secret } = await this.service.createEndpoint(
          {
            url: targetUrl,
            eventTypes: [eventType],
            includePersonalData: includePersonalData ?? false,
            description: `Registered with the API key "${key.name}"`,
          },
          {
            userId: key.createdBy.id,
            apiTokenId: key.id,
            permissions: key.permissions,
          }
        );

        return { id: endpoint.id, secret };
      },
      result => result.id
    );
  }

  @Delete(':id')
  @HttpCode(204)
  async unsubscribe(
    @Param('id') id: string,
    @Req() request: { user: ApiTokenSession }
  ): Promise<void> {
    const key = this.managing(request.user);

    await this.audited(
      key,
      {
        mutation: `DELETE /${WEBHOOK_SUBSCRIPTION_PATH}/:id`,
        action: AuditLogAction.delete,
        recordId: id,
      },
      () => this.service.deleteEndpointOfKey(id, key.id)
    );
  }

  private managing(key: ApiTokenSession): ApiTokenSession {
    if (!key.permissions.includes(CanManageWebhooks.id)) {
      throw new ForbiddenException(
        `The API key needs the permission ${CanManageWebhooks.id}.`
      );
    }

    return key;
  }

  private async audited<Result>(
    key: ApiTokenSession,
    call: AuditedCall,
    run: () => Promise<Result>,
    recordIdOf?: (result: Result) => string
  ): Promise<Result> {
    const entry = {
      mutation: call.mutation,
      action: call.action,
      entity: 'WebhookEndpoint',
      ...describeActor(key),
    };

    try {
      const result = await run();

      await this.audit.record({
        ...entry,
        recordId: recordIdOf?.(result) ?? call.recordId,
        success: true,
      });

      return result;
    } catch (error) {
      await this.audit.record({
        ...entry,
        recordId: call.recordId,
        success: false,
        errorMessage: error instanceof Error ? error.message : String(error),
      });

      throw error;
    }
  }
}
