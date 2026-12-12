import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { OutboxModule, OutboxStorage } from '@nestjs/outbox';
import { fromPrisma, PostgresOutboxStore } from '@nestjs/outbox/postgres';
import { WebhooksModule, WebhooksStorage } from '@nestjs/webhooks';
import { PostgresWebhookStore } from '@nestjs/webhooks/postgres';
import { PrismaClient } from '@prisma/client';
import { AuditLogModule } from '@wepublish/audit-log/api';
import { PrismaModule } from '@wepublish/nest-modules';
import { WebhookAccessTransport } from './webhook-access.transport';
import { WebhookAdminService } from './webhook-admin.service';
import { inMemoryStorage, webhooksOptions } from './webhook-config';
import { WebhookEndpointAccess } from './webhook-endpoint-access';
import { WebhookNotifier } from './webhook-notifier';
import { WebhookRetentionService } from './webhook-retention.service';
import { WebhookSender } from './webhook-sender';
import {
  WebhookApiKeyGuard,
  WebhookSubscriptionController,
} from './webhook-subscription.controller';
import { WebhookResolver } from './webhook.resolver';

/** What the transport injects; `WebhooksModule` imports it for that. */
@Module({
  imports: [PrismaModule],
  providers: [WebhookEndpointAccess, WebhookNotifier],
  exports: [PrismaModule, WebhookEndpointAccess, WebhookNotifier],
})
class WebhookAccessModule {}

/**
 * Outgoing webhooks, on `@nestjs/webhooks` and `@nestjs/outbox`: the package
 * stores endpoints, messages and deliveries (Postgres schemas
 * `nest_webhooks` and `nest_outbox`), signs, sends and logs. This module
 * adds what is We.Publish's own: the `@Webhook` decorator, the event
 * catalogue, the rule that an endpoint sends on behalf of its creator, the
 * feature switch, and the GraphQL administration of endpoints and
 * deliveries.
 *
 * Global, because `@Webhook` has the {@link WebhookSender} injected into
 * whatever class it decorates: a domain lib uses the decorator and imports
 * nothing else. The package's services (`WebhookEndpoints`,
 * `WebhookDeliveries`) are global too. `DragonflyModule` and
 * `FeaturesModule` come from the app.
 *
 * The package's tables are created by a Prisma migration that holds its SQL
 * (`PostgresWebhookStore.migrationSql()`), so the stores never migrate
 * themselves: after an upgrade of the package that needs a newer schema the
 * API refuses to start until such a migration exists.
 */
@Global()
@Module({
  imports: [
    PrismaModule,
    ConfigModule,
    AuditLogModule,
    WebhookAccessModule,
    OutboxModule.forRootAsync({
      useFactory: () => ({ allowInMemoryStorage: inMemoryStorage() }),
    }),
    WebhooksModule.forRootAsync({
      imports: [WebhookAccessModule],
      transport: WebhookAccessTransport,
      useFactory: () => webhooksOptions(),
    }),
  ],
  controllers: [WebhookSubscriptionController],
  providers: [
    WebhookApiKeyGuard,
    WebhookSender,
    WebhookRetentionService,
    WebhookAdminService,
    WebhookResolver,
    {
      provide: PostgresOutboxStore,
      inject: [PrismaClient, OutboxStorage],
      useFactory: (prisma: PrismaClient, storage: OutboxStorage) =>
        inMemoryStorage() ? null : (
          new PostgresOutboxStore(
            { executor: fromPrisma(prisma), migrate: false },
            storage
          )
        ),
    },
    {
      provide: PostgresWebhookStore,
      inject: [PrismaClient, WebhooksStorage],
      useFactory: (prisma: PrismaClient, storage: WebhooksStorage) =>
        inMemoryStorage() ? null : (
          new PostgresWebhookStore(
            { executor: fromPrisma(prisma), migrate: false },
            storage
          )
        ),
    },
  ],
  exports: [WebhookSender, WebhookAdminService],
})
export class WebhookModule {}
