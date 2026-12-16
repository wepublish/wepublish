import { Injectable } from '@nestjs/common';
import {
  HttpWebhookTransport,
  NonRetryableWebhookError,
  WebhookEndpoints,
  WebhookRequest,
  WebhookTransport,
  WebhookTransportResponse,
  WebhookTransportSendOptions,
} from '@nestjs/webhooks';
import { PrismaClient } from '@prisma/client';
import { privateTargetsAllowed } from './webhook-config';
import { WebhookEndpointAccess } from './webhook-endpoint-access';
import { WebhookNotifier } from './webhook-notifier';

const UNKNOWN_ENDPOINT =
  'We.Publish does not know who created this endpoint. Create it again.';

/**
 * The step every request of `@nestjs/webhooks` goes through. It adds the one
 * rule the package does not have: an endpoint sends on behalf of its
 * creator, and no longer than the creator may read the data. A refused
 * endpoint is paused; nothing is sent to it and nothing is kept for it
 * until someone switches it on again.
 *
 * The request itself is the package's: https only, public addresses only,
 * the address pinned after the check, no redirects.
 */
@Injectable()
export class WebhookAccessTransport extends WebhookTransport {
  http: WebhookTransport = new HttpWebhookTransport({
    allowHttp: privateTargetsAllowed(),
    allowPrivateNetworks: privateTargetsAllowed(),
  });

  constructor(
    private prisma: PrismaClient,
    private access: WebhookEndpointAccess,
    private endpoints: WebhookEndpoints,
    private notifier: WebhookNotifier
  ) {
    super();
  }

  async send(
    request: WebhookRequest,
    options: WebhookTransportSendOptions
  ): Promise<WebhookTransportResponse> {
    const settings = await this.prisma.webhookEndpointSettings.findUnique({
      where: { id: request.endpointId },
    });
    const verdict =
      settings ?
        await this.access.check(settings, request.type)
      : { allowed: false as const, reason: UNKNOWN_ENDPOINT };

    // `=== false` narrows in the non-strict libs that compile this too.
    if (verdict.allowed === false) {
      await this.pause(request, settings?.createdById ?? null, verdict.reason);

      throw new NonRetryableWebhookError(verdict.reason);
    }

    return this.http.send(request, options);
  }

  private async pause(
    { endpointId, url }: WebhookRequest,
    createdById: string | null,
    reason: string
  ) {
    await this.endpoints.update(endpointId, { enabled: false });

    // Only the request that wrote the reason reports it.
    const { count } = await this.prisma.webhookEndpointSettings.updateMany({
      where: { id: endpointId, pausedReason: null },
      data: { pausedReason: reason },
    });

    this.access.forget(endpointId);

    if (count) {
      await this.notifier.endpointPaused(
        { id: endpointId, url, createdById },
        reason
      );
    }
  }
}
