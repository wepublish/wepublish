import { renewalFailedCoverage } from './renewal-failed-coverage';

const method = (
  name: string,
  offSessionPayments: boolean | null,
  active = true
) =>
  ({
    id: name,
    name,
    active,
    paymentProvider:
      offSessionPayments === null ? null : { id: name, offSessionPayments },
  }) as any;

const card = method('Card', true);
const twint = method('Twint', true);
const invoice = method('Invoice', false);
const orphan = method('Orphan', null);
const retired = method('Retired card', true, false);

describe('whom the failed-renewal message of a flow can reach', () => {
  it('splits the payment methods of the flow by whether renewals are charged automatically', () => {
    expect(
      renewalFailedCoverage({ paymentMethods: [card, invoice, twint] }, [])
    ).toEqual({ charging: ['Card', 'Twint'], notCharging: ['Invoice'] });
  });

  it('reads a flow without payment methods as every active one: the default flow takes them all', () => {
    expect(
      renewalFailedCoverage({ paymentMethods: [] }, [card, invoice, retired])
    ).toEqual({ charging: ['Card'], notCharging: ['Invoice'] });
  });

  it('keeps to the methods of the flow where it names some', () => {
    expect(
      renewalFailedCoverage({ paymentMethods: [invoice] }, [card, invoice])
    ).toEqual({ charging: [], notCharging: ['Invoice'] });
  });

  it('counts a method whose provider is gone as never charging', () => {
    expect(renewalFailedCoverage({ paymentMethods: [orphan] }, [])).toEqual({
      charging: [],
      notCharging: ['Orphan'],
    });
  });
});
