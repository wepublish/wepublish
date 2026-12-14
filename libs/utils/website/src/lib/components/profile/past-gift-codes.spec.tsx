import { screen } from '@testing-library/react';
import {
  mockPaymentMethod,
  mockSensitiveDataUser,
  renderWithProviders,
} from '@wepublish/mocks/website';
import {
  FullMyGiftCodeFragment,
  GiftCodeStatus,
  MyGiftCodesDocument,
} from '@wepublish/website/api';
import { t } from 'i18next';

import { PastGiftCodes } from './past-gift-codes';

const giftCode = (
  name: string,
  overrides: Partial<FullMyGiftCodeFragment> = {}
): FullMyGiftCodeFragment => ({
  __typename: 'GiftCode',
  id: name,
  code: null,
  status: GiftCodeStatus.Ordered,
  paid: false,
  recipientName: null,
  issuedAt: null,
  expiresAt: null,
  redeemedAt: null,
  canceledAt: null,
  paymentMethod: null,
  offer: {
    __typename: 'GiftCodeOffer',
    id: `offer-${name}`,
    name,
    paymentMethods: [mockPaymentMethod()],
  },
  ...overrides,
});

describe('PastGiftCodes', () => {
  it('lists the redeemed, canceled and expired codes, not the open ones', async () => {
    renderWithProviders(<PastGiftCodes />, {
      mocks: [
        {
          request: { query: MyGiftCodesDocument },
          result: {
            data: {
              myGiftCodes: [
                giftCode('Geschenk offen'),
                giftCode('Geschenk eingelöst', {
                  status: GiftCodeStatus.Redeemed,
                  paid: true,
                  code: 'ABCD-EFGH-JKMN',
                  redeemedAt: '2026-11-20T00:00:00.000Z',
                }),
                giftCode('Geschenk storniert', {
                  status: GiftCodeStatus.Canceled,
                }),
              ],
            },
          },
        },
      ],
      user: mockSensitiveDataUser(),
    });

    expect(
      screen.getByRole('heading', { name: t('giftCode.profile.past') })
    ).toBeInTheDocument();
    expect(await screen.findByText('Geschenk eingelöst')).toBeInTheDocument();
    expect(screen.getByText('Geschenk storniert')).toBeInTheDocument();
    expect(screen.queryByText('Geschenk offen')).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: t('navbar.backToProfile') })
    ).toHaveAttribute('href', '/profile');
  });
});
