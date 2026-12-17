import { PaymentPeriodicity } from '@prisma/client';

export const PAYMENT_PERIODICITY_VALUES = {
  monthly: { description: 'Every month.' },
  quarterly: { description: 'Every 3 months.' },
  biannual: { description: 'Every 6 months.' },
  yearly: { description: 'Every 12 months.' },
  biennial: { description: 'Every 24 months.' },
  lifetime: { description: 'Paid once, counts as 1200 months.' },
};

export function mapPaymentPeriodToMonths(periodicity: PaymentPeriodicity) {
  switch (periodicity) {
    case PaymentPeriodicity.lifetime:
      return 1200;
    case PaymentPeriodicity.biennial:
      return 24;
    case PaymentPeriodicity.yearly:
      return 12;
    case PaymentPeriodicity.biannual:
      return 6;
    case PaymentPeriodicity.quarterly:
      return 3;
    case PaymentPeriodicity.monthly:
      return 1;
    default:
      throw new Error(
        `Enum for PaymentPeriodicity ${periodicity} not defined!`
      );
  }
}
