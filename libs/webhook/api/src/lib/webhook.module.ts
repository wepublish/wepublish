import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '@wepublish/nest-modules';
import { privateTargetsAllowed } from './outgoing-request-guard';
import { WebhookDeliveryExecutor } from './webhook-delivery-executor';
import { WebhookDispatcher } from './webhook-dispatcher.service';
import { WebhookEmitter } from './webhook-emitter';
import { WebhookEndpointAccess } from './webhook-endpoint-access';
import { WebhookHttpClient } from './webhook-http-client';
import { WebhookNotifier } from './webhook-notifier';
import { WebhookRetentionService } from './webhook-retention.service';
import { WebhookSecrets } from './webhook-secrets';

/**
 * Outgoing webhooks. Domain libs import this module for the
 * {@link WebhookEmitter}; it imports no domain lib and reads through Prisma.
 * `DragonflyModule` and `FeaturesModule` are global and come from the app.
 */
@Module({
  imports: [PrismaModule, ConfigModule],
  providers: [
    WebhookEmitter,
    WebhookDispatcher,
    WebhookDeliveryExecutor,
    WebhookEndpointAccess,
    WebhookNotifier,
    WebhookSecrets,
    WebhookRetentionService,
    {
      provide: WebhookHttpClient,
      useFactory: () =>
        new WebhookHttpClient({
          allowPrivateTargets: privateTargetsAllowed(),
        }),
    },
  ],
  exports: [WebhookEmitter, WebhookSecrets],
})
export class WebhookModule {}
