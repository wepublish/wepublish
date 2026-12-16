import { FullPaymentMethodFragment } from '@wepublish/editor/api';
import { createContext } from 'react';

type PaymentMethodCharging = Pick<
  FullPaymentMethodFragment,
  'id' | 'name' | 'active' | 'paymentProvider'
>;

/** Every payment method, for the flows that name none. */
export const PaymentMethodsContext = createContext<PaymentMethodCharging[]>([]);

/**
 * A renewal can only fail where it is charged automatically, which is a
 * switch of the payment provider. Tells for which payment methods of a flow
 * the failed-renewal message can ever go out, by name. A flow that names no
 * payment method takes every one.
 */
export function renewalFailedCoverage(
  flow: { paymentMethods: PaymentMethodCharging[] },
  allPaymentMethods: PaymentMethodCharging[]
): { charging: string[]; notCharging: string[] } {
  const methods =
    flow.paymentMethods.length ?
      flow.paymentMethods
    : allPaymentMethods.filter(method => method.active);
  const charges = (method: PaymentMethodCharging) =>
    !!method.paymentProvider?.offSessionPayments;

  return {
    charging: methods.filter(charges).map(method => method.name),
    notCharging: methods
      .filter(method => !charges(method))
      .map(method => method.name),
  };
}
