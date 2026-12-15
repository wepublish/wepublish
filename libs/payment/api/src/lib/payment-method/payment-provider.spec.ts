import { PrismaClient } from '@prisma/client';
import { PaymentProviderDataloader } from './payment-provider.dataloader';
import { PaymentProviderService } from './payment-provider.service';

const rows = [
  { id: 'stripe', name: 'Stripe', offSessionPayments: true },
  { id: 'bexio', name: 'Bexio', offSessionPayments: false },
  // Never set on a provider that was created before the switch existed.
  { id: 'payrexx', name: 'Payrexx', offSessionPayments: null },
];

function setup() {
  const findMany = vi.fn(async () => rows);
  const prisma = {
    settingPaymentProvider: { findMany },
  } as unknown as PrismaClient;

  return { prisma, findMany };
}

describe('whether a payment provider charges renewals by itself', () => {
  it('is told for every provider of the list', async () => {
    const { prisma, findMany } = setup();

    await expect(
      new PaymentProviderService(prisma).getAllPaymentProviders()
    ).resolves.toEqual([
      { id: 'stripe', name: 'Stripe', offSessionPayments: true },
      { id: 'bexio', name: 'Bexio', offSessionPayments: false },
      { id: 'payrexx', name: 'Payrexx', offSessionPayments: false },
    ]);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: { id: true, name: true, offSessionPayments: true },
      })
    );
  });

  it('is told for the provider of a payment method', async () => {
    const { prisma } = setup();
    const loader = new PaymentProviderDataloader(prisma);

    await expect(loader.load('payrexx')).resolves.toEqual({
      id: 'payrexx',
      name: 'Payrexx',
      offSessionPayments: false,
    });
    await expect(loader.load('stripe')).resolves.toEqual({
      id: 'stripe',
      name: 'Stripe',
      offSessionPayments: true,
    });
  });
});
