import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import {
  InvoicePaidListener,
  InvoicePaidNotifier,
} from '@wepublish/payment/api';

import { RenewalSuccessMailService } from '../renewal-mail/renewal-success-mail.service';
import { legacySubscriptionWhere } from './legacy-subscription';

/**
 * Ends the legacy state of an imported subscription with the first payment
 * registered here. It runs after the renewal mail, so that mail still comes
 * from the legacy flow: listeners run in the order they registered, so the
 * renewal mail is registered here first (registering it again is a no-op).
 */
@Injectable()
export class LegacySubscriptionService
  implements InvoicePaidListener, OnModuleInit
{
  constructor(
    private prisma: PrismaClient,
    private invoicePaidNotifier: InvoicePaidNotifier,
    @Inject(RenewalSuccessMailService)
    private renewalMail: InvoicePaidListener
  ) {}

  onModuleInit() {
    this.invoicePaidNotifier.register(this.renewalMail);
    this.invoicePaidNotifier.register(this);
  }

  async onInvoicePaid(invoiceId: string): Promise<void> {
    await this.prisma.subscription.updateMany({
      where: {
        invoices: { some: { id: invoiceId } },
        ...legacySubscriptionWhere(true),
      },
      data: { legacyEndedAt: new Date() },
    });
  }
}
