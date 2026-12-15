import { screen } from '@testing-library/react';
import {
  mockPaymentMethod,
  renderWithProviders,
} from '@wepublish/mocks/website';
import { FullMyGiftCodeFragment, GiftCodeStatus } from '@wepublish/website/api';
import { t } from 'i18next';
import {
  GiftCodeListItem,
  isOpenGiftCode,
  isPastGiftCode,
} from './gift-code-list';

const giftCode = (
  overrides: Partial<FullMyGiftCodeFragment> = {}
): FullMyGiftCodeFragment => ({
  __typename: 'GiftCode',
  id: 'gc-1',
  code: 'ABCD-EFGH-JKMN',
  status: GiftCodeStatus.Issued,
  paid: true,
  recipientName: null,
  issuedAt: '2026-11-01T00:00:00.000Z',
  expiresAt: '2027-11-01T00:00:00.000Z',
  redeemedAt: null,
  canceledAt: null,
  paymentMethod: null,
  offer: {
    __typename: 'GiftCodeOffer',
    id: 'offer-1',
    name: 'Geschenk Abo Plus',
    paymentMethods: [mockPaymentMethod()],
  },
  ...overrides,
});

describe('gift code lists', () => {
  it.each([
    [giftCode({ status: GiftCodeStatus.Redeemed }), true],
    [giftCode({ status: GiftCodeStatus.Canceled, paid: false }), true],
    [giftCode({ status: GiftCodeStatus.Expired }), true],
    [giftCode(), false],
    [giftCode({ status: GiftCodeStatus.Ordered, paid: false }), false],
    [giftCode({ status: GiftCodeStatus.Redeemed, paid: false }), false],
  ])('puts each code in exactly one list (%#)', (code, past) => {
    expect(isPastGiftCode(code)).toBe(past);
    expect(isOpenGiftCode(code)).toBe(!past);
  });

  it('says when a past code was redeemed and offers nothing to do', () => {
    renderWithProviders(
      <GiftCodeListItem
        {...giftCode({
          status: GiftCodeStatus.Redeemed,
          redeemedAt: '2026-11-20T00:00:00.000Z',
        })}
      />
    );

    expect(
      screen.getByText(t('giftCode.profile.redeemedAt', { date: '' }), {
        exact: false,
      })
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/giftCode\.profile\.redeemableUntil|Einlösbar bis/)
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('marks a canceled code without asking to pay it', () => {
    renderWithProviders(
      <GiftCodeListItem
        {...giftCode({
          status: GiftCodeStatus.Canceled,
          paid: false,
          code: null,
        })}
      />
    );

    expect(
      screen.getByText(t('giftCode.profile.canceled'))
    ).toBeInTheDocument();
    expect(
      screen.queryByText(t('giftCode.profile.unpaid'))
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(t('giftCode.profile.codeAfterPayment'))
    ).not.toBeInTheDocument();
  });

  it('marks an expired code', () => {
    renderWithProviders(
      <GiftCodeListItem {...giftCode({ status: GiftCodeStatus.Expired })} />
    );

    expect(screen.getByText(t('giftCode.profile.expired'))).toBeInTheDocument();
  });
});
