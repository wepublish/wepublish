import { Injectable } from '@nestjs/common';
import { WebhookEndpoint } from '@prisma/client';
import { logger } from '@wepublish/utils/api';

type NotifiedEndpoint = Pick<WebhookEndpoint, 'id' | 'url' | 'createdById'>;

export type ExhaustedDelivery = {
  deliveryId: string;
  eventId: string;
  eventType: string;
};

/**
 * Where the dispatcher reports what an endpoint's owner has to know. For now
 * it writes to the log; the mail to the creator and the admins replaces the
 * body of these methods, the callers stay as they are.
 */
@Injectable()
export class WebhookNotifier {
  async endpointPaused(endpoint: NotifiedEndpoint, reason: string) {
    logger('webhook').warn(
      { endpointId: endpoint.id, url: endpoint.url, reason },
      'Webhook endpoint paused'
    );
  }

  async endpointDisabled(endpoint: NotifiedEndpoint, reason: string) {
    logger('webhook').warn(
      { endpointId: endpoint.id, url: endpoint.url, reason },
      'Webhook endpoint disabled'
    );
  }

  async deliveryExhausted(
    endpoint: NotifiedEndpoint,
    delivery: ExhaustedDelivery
  ) {
    logger('webhook').warn(
      { endpointId: endpoint.id, url: endpoint.url, ...delivery },
      'Webhook delivery failed after the last retry'
    );
  }
}
