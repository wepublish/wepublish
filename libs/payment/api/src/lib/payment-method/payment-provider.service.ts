import { Injectable } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PaymentProviderService {
  constructor(protected prisma: PrismaClient) {}

  async getAllPaymentProviders() {
    const providers = await this.prisma.settingPaymentProvider.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        offSessionPayments: true,
      },
    });

    return providers.map(provider => ({
      ...provider,
      offSessionPayments: !!provider.offSessionPayments,
    }));
  }
}
