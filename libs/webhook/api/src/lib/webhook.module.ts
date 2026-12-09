import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '@wepublish/nest-modules';
import { privateTargetsAllowed } from './outgoing-request-guard';
import { WebhookEndpointAccess } from './webhook-endpoint-access';
import { WebhookHttpClient } from './webhook-http-client';
import { WebhookNotifier } from './webhook-notifier';
import { WebhookRetentionService } from './webhook-retention.service';
import { WebhookSecrets } from './webhook-secrets';
import { WebhookSender } from './webhook-sender';

/**
 * Outgoing webhooks. Global, because `@Webhook` has the {@link WebhookSender}
 * injected into whatever class it decorates: a domain lib uses the decorator
 * and imports nothing else. The module imports no domain lib and reads
 * through Prisma. `DragonflyModule` and `FeaturesModule` are global too and
 * come from the app.
 */
@Global()
@Module({
  imports: [PrismaModule, ConfigModule],
  providers: [
    WebhookSender,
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
  exports: [WebhookSender, WebhookSecrets],
})
export class WebhookModule {}
