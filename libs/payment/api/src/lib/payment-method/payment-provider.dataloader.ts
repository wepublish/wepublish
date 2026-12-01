import { createOptionalsArray, DataLoaderService } from '@wepublish/utils/api';
import { PrismaClient } from '@prisma/client';
import { Injectable, Scope } from '@nestjs/common';
import { PaymentProvider } from './payment-method.model';

@Injectable({ scope: Scope.REQUEST })
export class PaymentProviderDataloader extends DataLoaderService<PaymentProvider> {
  constructor(protected prisma: PrismaClient) {
    super();
  }

  protected async loadByKeys(ids: string[]) {
    const providers = await this.prisma.settingPaymentProvider.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        name: true,
        offSessionPayments: true,
      },
    });

    return createOptionalsArray(
      ids,
      providers.map(provider => ({
        ...provider,
        offSessionPayments: !!provider.offSessionPayments,
      })),
      'id'
    );
  }
}
