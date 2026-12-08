import { Injectable, Logger } from '@nestjs/common';
import { describeError } from '@wepublish/utils/api';
import { WebhookContext } from '@wepublish/webhook/api';
import { InvoicePaidWebhooks } from './invoice-webhook-events';

export interface InvoicePaidListener {
  onInvoicePaid(invoiceId: string): Promise<void>;
}

@Injectable()
export class InvoicePaidNotifier {
  private logger = new Logger('InvoicePaidNotifier');
  private listeners: InvoicePaidListener[] = [];

  public register(listener: InvoicePaidListener): void {
    if (this.listeners.includes(listener)) {
      return;
    }

    this.listeners.push(listener);
  }

  /**
   * Also called for invoices a provider still has open and after a
   * chargeback, and more than once per invoice; the webhooks read the
   * invoice themselves and report a payment once.
   */
  @InvoicePaidWebhooks(({ args: [id] }: WebhookContext<[string]>) => id)
  public async notify(invoiceId: string): Promise<void> {
    for (const listener of this.listeners) {
      try {
        await listener.onInvoicePaid(invoiceId);
      } catch (error) {
        this.logger.error(
          `Invoice paid listener failed for invoice ${invoiceId}: ${describeError(error)}`
        );
      }
    }
  }
}
