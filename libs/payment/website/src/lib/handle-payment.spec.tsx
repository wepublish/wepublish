import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  mockMemberPlan,
  mockOperation,
  mockPayment,
  renderWithProviders,
} from '@wepublish/mocks/website';
import {
  PayInvoiceDocument,
  PaymentState,
  SubscribeDocument,
  UpgradeDocument,
} from '@wepublish/website/api';
import { BuilderMeta } from '@wepublish/website/builder';

import { usePayInvoice, useSubscribe, useUpgrade } from './handle-payment';

const paid = mockPayment({ state: PaymentState.Paid });
const absolute = (path: string) => `${window.location.origin}${path}`;

const payments = {
  useSubscribe: {
    hook: useSubscribe,
    document: SubscribeDocument,
    data: { createUserSubscription: paid },
    successPage: () => absolute('/abo/danke'),
  },
  useUpgrade: {
    hook: useUpgrade,
    document: UpgradeDocument,
    data: { upgradeUserSubscription: paid },
    successPage: () => absolute('/abo/danke'),
  },
  usePayInvoice: {
    hook: usePayInvoice,
    document: PayInvoiceDocument,
    data: { createPaymentFromInvoice: paid },
    successPage: () => '/abo/danke',
  },
};

type PaymentName = keyof typeof payments;

const memberPlan = mockMemberPlan({
  successPage: { __typename: 'Page', id: 'danke', url: '/abo/danke' },
  failPage: null,
} as never);

const Probe = ({ name }: { name: PaymentName }) => {
  const [pay, redirectPages] = payments[name].hook();

  return (
    <>
      <button
        onClick={() =>
          (pay as (...args: unknown[]) => Promise<unknown>)(memberPlan, {
            variables: {},
          })
        }
      >
        pay
      </button>
      <output>{redirectPages?.successUrl}</output>
    </>
  );
};

const payExpecting = async (
  name: PaymentName,
  successURL: string,
  meta: Partial<BuilderMeta> = {}
) => {
  const { document, data } = payments[name];

  renderWithProviders(<Probe name={name} />, {
    mocks: [
      mockOperation(
        document as never,
        {
          variables: { successURL, failureURL: absolute('/profile') },
          data: { __typename: 'Mutation', ...data },
        } as never
      ),
    ],
    builder: { meta },
  });
  await userEvent.setup().click(screen.getByRole('button', { name: 'pay' }));

  return screen.getByRole('status').textContent;
};

describe('payment success url', () => {
  it.each(Object.keys(payments) as PaymentName[])(
    'is the plain success page for %s',
    async name => {
      const successUrl = payments[name].successPage();

      expect(await payExpecting(name, successUrl)).toBe(successUrl);
    }
  );

  it.each([
    ['useSubscribe', 'subscription'],
    ['useUpgrade', 'upgrade'],
    ['usePayInvoice', 'invoice'],
  ] as const)(
    'names the conversion for %s when the tenant asks for it',
    async (name, conversion) => {
      const successUrl = `${payments[name].successPage()}?wepConversion=${conversion}`;

      expect(
        await payExpecting(name, successUrl, {
          paymentSuccessConversionParam: true,
        })
      ).toBe(successUrl);
    }
  );
});
