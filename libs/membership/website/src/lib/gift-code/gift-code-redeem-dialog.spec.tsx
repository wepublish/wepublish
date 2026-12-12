import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  mockGiftCodeRedemption,
  mockOperation,
  mockSensitiveDataUser,
  renderWithProviders,
} from '@wepublish/mocks/website';
import { RedeemGiftCodeDocument } from '@wepublish/website/api';
import { t } from 'i18next';
import { GiftCodeRedeemDialog } from './gift-code-redeem-dialog';

const renderDialog = (
  mocks = [] as Parameters<typeof renderWithProviders>[1]['mocks']
) => {
  const onClose = vi.fn();
  const onRedeemed = vi.fn();

  renderWithProviders(
    <GiftCodeRedeemDialog
      open
      onClose={onClose}
      onRedeemed={onRedeemed}
    />,
    { mocks, user: mockSensitiveDataUser() }
  );

  return { onClose, onRedeemed, user: userEvent.setup() };
};

describe('GiftCodeRedeemDialog', () => {
  it('asks for the code under its own title', () => {
    renderDialog();

    expect(
      screen.getByRole('dialog', { name: t('giftCode.redeem.title') })
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(t('giftCode.redeem.code'))
    ).toBeInTheDocument();
  });

  it('tells the profile once the code is redeemed', async () => {
    const { onRedeemed, user } = renderDialog([
      mockOperation(RedeemGiftCodeDocument, {
        variables: { code: 'ABCD-EFGH-JKLM' },
        data: {
          __typename: 'Mutation',
          redeemGiftCode: mockGiftCodeRedemption(),
        },
      }),
    ]);

    await user.type(
      screen.getByLabelText(t('giftCode.redeem.code')),
      'ABCD-EFGH-JKLM'
    );
    await user.click(
      screen.getByRole('button', { name: t('giftCode.redeem.submit') })
    );

    await waitFor(() => expect(onRedeemed).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('closes', async () => {
    const { onClose, user } = renderDialog();

    await user.click(
      screen.getByRole('button', { name: t('giftCode.redeem.close') })
    );

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
