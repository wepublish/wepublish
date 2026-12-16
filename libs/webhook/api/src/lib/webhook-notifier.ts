import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { WebhooksEvents } from '@nestjs/webhooks';
import { logger } from '@wepublish/utils/api';

type NotifiedEndpoint = {
  id: string;
  url?: string;
  createdById?: string | null;
};

const DISABLED_BECAUSE = {
  gone: 'The receiver answered 410 Gone: it no longer wants these messages.',
  failing:
    'No message was accepted for five days. Check the receiver, then switch the endpoint on again.',
};

/**
 * Where an endpoint's owner is told what they have to know. For now it
 * writes to the log; the mail to the creator and the admins replaces the
 * body of these methods, the callers stay as they are.
 */
@Injectable()
export class WebhookNotifier implements OnModuleInit, OnModuleDestroy {
  private subscription?: { unsubscribe(): void };

  constructor(@Optional() private events?: WebhooksEvents) {}

  /** `@nestjs/webhooks` switches dead endpoints off itself and says so. */
  onModuleInit() {
    this.subscription = this.events?.events$.subscribe(event => {
      if (event.type === 'endpoint-disabled') {
        void this.endpointDisabled(
          { id: event.endpointId },
          DISABLED_BECAUSE[event.reason]
        );
      }
    });
  }

  onModuleDestroy() {
    this.subscription?.unsubscribe();
  }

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
}
