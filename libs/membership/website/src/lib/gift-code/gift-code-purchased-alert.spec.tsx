import { screen } from '@testing-library/react';
import { renderWithProviders } from '@wepublish/mocks/website';
import { t } from 'i18next';
import { GiftCodePurchasedAlert } from './gift-code-purchased-alert';

describe('GiftCodePurchasedAlert', () => {
  it('thanks the buyer when they come back from buying a gift', () => {
    renderWithProviders(<GiftCodePurchasedAlert />, {
      router: { asPath: '/profile?giftCode=purchased&invoiceId=1' },
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      t('giftCode.purchase.success')
    );
  });

  it('stays hidden otherwise', () => {
    renderWithProviders(<GiftCodePurchasedAlert />, {
      router: { asPath: '/profile?error=Card%20declined' },
    });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
