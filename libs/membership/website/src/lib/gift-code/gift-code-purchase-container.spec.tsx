import type { MockLink } from '@apollo/client/testing';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  mockChallenge,
  mockChallengeQuery,
  mockChallengeToken,
  mockGiftCodeOffer,
  mockOperation,
  mockPayment,
  mockPaymentMethod,
  mockSensitiveDataUser,
  mockSessionWithoutUser,
  renderWithProviders,
  TEST_CAPTCHA_LABEL,
} from '@wepublish/mocks/website';
import {
  Currency,
  PaymentPeriodicity,
  PaymentState,
  PurchaseGiftCodeDocument,
  RegisterDocument,
} from '@wepublish/website/api';
import { t } from 'i18next';
import { formatCurrency } from '../formatters/format-currency';
import { MemberPlanPickerRadios } from '../memberplan-picker/memberplan-picker';
import { MemberPlanItemPicker } from '../memberplan-picker/memberplan-picker-item';
import { GiftCodePurchase } from './gift-code-purchase';
import { GiftCodePurchaseContainer } from './gift-code-purchase-container';

type ChallengeResult = Parameters<typeof GiftCodePurchase>[0]['challenge'];

const card = mockPaymentMethod({ name: 'Karte', description: 'Stripe' });
const twint = mockPaymentMethod({ name: 'Twint', description: 'Payrexx' });

const yearly = mockGiftCodeOffer({
  name: 'Ein Jahr verschenken',
  periodicity: PaymentPeriodicity.Yearly,
  price: 12000,
  paymentMethods: [card, twint],
});

const monthly = mockGiftCodeOffer({
  name: 'Einen Monat verschenken',
  periodicity: PaymentPeriodicity.Monthly,
  price: 1500,
  allowDiscountCodes: true,
  paymentMethods: [twint],
});

const redirectUrl = (path: string) => `${window.location.origin}${path}`;

const withInfo = (path: string, key: string) =>
  `${redirectUrl(path)}?${new URLSearchParams({ info: t(key) })}`;

const afterPayment = withInfo(
  '/profile',
  'giftCode.purchase.ordered.afterPayment'
);

const purchase = (variables: Record<string, unknown>) =>
  mockOperation(PurchaseGiftCodeDocument, {
    variables: {
      successURL: afterPayment,
      failureURL: redirectUrl('/profile'),
      ...variables,
    },
    data: {
      __typename: 'Mutation',
      purchaseGiftCode: mockPayment({ state: PaymentState.Paid }),
    },
  });

type Props = Partial<Parameters<typeof GiftCodePurchaseContainer>[0]>;

const renderContainer = (
  mocks: ReadonlyArray<MockLink.MockedResponse>,
  props: Props = {},
  loggedIn = true
) =>
  renderWithProviders(
    <GiftCodePurchaseContainer
      offers={[yearly, monthly]}
      fields={[]}
      askRecipientName
      showDiscountCodes
      {...props}
    />,
    { mocks, user: loggedIn ? mockSensitiveDataUser() : null }
  );

const buyButton = (amount: number) =>
  screen.getByRole('button', {
    name: name => name.includes(formatCurrency(amount, Currency.Chf)),
  });

describe('GiftCodePurchaseContainer', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('shows the offers as the same cards as the subscription plans', () => {
    const { container } = renderContainer([]);

    const group = screen.getByRole('radiogroup', {
      name: t('giftCode.purchase.chooseOffer'),
    });

    expect(group).toHaveClass(MemberPlanPickerRadios.toString().slice(1));
    expect(
      container.querySelectorAll(
        `${MemberPlanItemPicker.toString()} input[type="radio"]`
      )
    ).toHaveLength(2);
    expect(
      screen.getByLabelText(monthly.name, { exact: false })
    ).toHaveAttribute('type', 'radio');
  });

  it('preselects the default offer', () => {
    renderContainer([], { defaultOfferId: monthly.id });

    expect(screen.getByLabelText(monthly.name, { exact: false })).toBeChecked();
  });

  it('buys the first offer for the named recipient', async () => {
    const user = userEvent.setup();
    renderContainer([
      purchase({
        offerId: yearly.id,
        recipientName: 'Anna',
        discountCode: null,
        paymentMethodId: card.id,
      }),
    ]);

    expect(screen.getByLabelText(yearly.name, { exact: false })).toBeChecked();

    await user.type(
      screen.getByLabelText(t('giftCode.purchase.recipientName')),
      'Anna'
    );
    await user.click(buyButton(120));

    await waitFor(() => expect(window.location.href).toBe(afterPayment));
  });

  it('asks for the recipient only when the block wants it', async () => {
    const user = userEvent.setup();
    renderContainer(
      [
        purchase({
          offerId: yearly.id,
          recipientName: null,
          discountCode: null,
          paymentMethodId: card.id,
        }),
      ],
      { askRecipientName: false }
    );

    expect(
      screen.queryByLabelText(t('giftCode.purchase.recipientName'))
    ).not.toBeInTheDocument();

    await user.click(buyButton(120));

    await waitFor(() => expect(window.location.href).toBe(afterPayment));
  });

  it("sends the buyer to the offer's own pages after paying", async () => {
    const user = userEvent.setup();
    const withPages = mockGiftCodeOffer({
      ...yearly,
      successPage: { __typename: 'Page', url: redirectUrl('/danke') },
      failPage: { __typename: 'Page', url: redirectUrl('/schade') },
    });
    renderContainer(
      [
        purchase({
          offerId: withPages.id,
          recipientName: null,
          discountCode: null,
          paymentMethodId: card.id,
          successURL: withInfo(
            '/danke',
            'giftCode.purchase.ordered.afterPayment'
          ),
          failureURL: redirectUrl('/schade'),
        }),
      ],
      { offers: [withPages] }
    );

    await user.click(buyButton(120));

    await waitFor(() =>
      expect(window.location.href).toBe(
        withInfo('/danke', 'giftCode.purchase.ordered.afterPayment')
      )
    );
  });

  it.each([
    [{ issueBeforePayment: true }, 'giftCode.purchase.ordered.visible'],
    [
      { issueBeforePayment: true, redeemBeforePayment: true },
      'giftCode.purchase.ordered.redeemable',
    ],
  ])(
    'tells the buyer what they can do with the code (%o)',
    async (flags, key) => {
      const user = userEvent.setup();
      const early = mockGiftCodeOffer({ ...yearly, ...flags });
      renderContainer(
        [
          purchase({
            offerId: early.id,
            recipientName: null,
            discountCode: null,
            paymentMethodId: card.id,
            successURL: withInfo('/profile', key),
          }),
        ],
        { offers: [early] }
      );

      await user.click(buyButton(120));

      await waitFor(() =>
        expect(window.location.href).toBe(withInfo('/profile', key))
      );
    }
  );

  it('shows a spinner on the button while buying', async () => {
    const user = userEvent.setup();
    renderContainer(
      [
        {
          ...purchase({
            offerId: yearly.id,
            recipientName: null,
            discountCode: null,
            paymentMethodId: card.id,
          }),
          delay: Infinity,
        },
      ],
      { askRecipientName: false }
    );
    const button = buyButton(120);

    await user.click(button);

    expect(await within(button).findByRole('progressbar')).toBeVisible();
    expect(button).toBeDisabled();
  });

  it('lets the buyer leave the recipient name empty', async () => {
    const user = userEvent.setup();
    renderContainer([
      purchase({
        offerId: yearly.id,
        recipientName: null,
        discountCode: null,
        paymentMethodId: card.id,
      }),
    ]);

    await user.click(buyButton(120));

    await waitFor(() => expect(window.location.href).toBe(afterPayment));
  });

  it('keeps the buy button enabled for a logged-in buyer while a challenge loads', () => {
    renderWithProviders(
      <GiftCodePurchase
        offers={[yearly]}
        fields={[]}
        challenge={{ loading: true } as ChallengeResult}
        onPurchase={vi.fn()}
        onPurchaseWithRegister={vi.fn()}
      />,
      { user: mockSensitiveDataUser() }
    );

    expect(buyButton(120)).toBeEnabled();
  });

  it('offers a discount code only for offers that allow it', async () => {
    const user = userEvent.setup();
    renderContainer([
      purchase({
        offerId: monthly.id,
        recipientName: 'Anna',
        discountCode: 'GIFT10',
        paymentMethodId: twint.id,
      }),
    ]);

    expect(
      screen.queryByLabelText(t('subscribe.discountCode.label'))
    ).not.toBeInTheDocument();

    await user.click(screen.getByLabelText(monthly.name, { exact: false }));
    await user.type(
      screen.getByLabelText(t('subscribe.discountCode.label')),
      'GIFT10'
    );
    await user.type(
      screen.getByLabelText(t('giftCode.purchase.recipientName')),
      'Anna'
    );
    await user.click(buyButton(15));

    await waitFor(() => expect(window.location.href).toBe(afterPayment));
  });

  it('hides the discount code when the block does not show it', async () => {
    const user = userEvent.setup();
    renderContainer([], { showDiscountCodes: false });

    await user.click(screen.getByLabelText(monthly.name, { exact: false }));

    expect(
      screen.queryByLabelText(t('subscribe.discountCode.label'))
    ).not.toBeInTheDocument();
  });

  it('registers a logged out buyer and then buys', async () => {
    const user = userEvent.setup();
    const challenge = mockChallenge({ challengeID: 'gift-challenge' });
    const { setToken } = renderContainer(
      [
        mockChallengeQuery(challenge),
        mockOperation(RegisterDocument, {
          variables: {
            name: 'Bar',
            email: 'foobar@email.com',
            challengeAnswer: {
              challengeID: 'gift-challenge',
              challengeSolution: mockChallengeToken,
            },
          },
          data: {
            __typename: 'Mutation',
            registerMember: {
              __typename: 'Registration',
              session: mockSessionWithoutUser(),
              user: mockSensitiveDataUser({
                firstName: null,
                name: 'Bar',
                email: 'foobar@email.com',
              }),
            },
          },
        }),
        purchase({
          offerId: yearly.id,
          recipientName: 'Anna',
          discountCode: null,
          paymentMethodId: card.id,
        }),
      ],
      {},
      false
    );

    expect(
      screen.getByRole('heading', { name: t('giftCode.purchase.yourDetails') })
    ).toBeInTheDocument();

    await user.type(
      screen.getByLabelText(t('giftCode.purchase.recipientName')),
      'Anna'
    );
    await user.type(screen.getByLabelText(t('user.form.lastName')), 'Bar');
    await user.type(
      screen.getByLabelText(t('user.form.email')),
      'foobar@email.com'
    );
    await screen.findByRole(
      'group',
      { name: TEST_CAPTCHA_LABEL },
      { timeout: 10_000 }
    );
    await user.click(buyButton(120));

    await waitFor(() => expect(setToken).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(window.location.href).toBe(afterPayment));
  });

  it('redirects to the fail page with the message when buying fails', async () => {
    const user = userEvent.setup();
    renderContainer(
      [
        mockOperation(PurchaseGiftCodeDocument, {
          variables: {
            offerId: yearly.id,
            recipientName: null,
            discountCode: null,
            paymentMethodId: card.id,
            successURL: afterPayment,
            failureURL: redirectUrl('/profile'),
          },
          errors: [{ message: 'Card declined' }],
        }),
      ],
      { askRecipientName: false }
    );

    await user.click(buyButton(120));

    await waitFor(() =>
      expect(window.location.href).toBe(
        `${redirectUrl('/profile')}?error=Card%20declined`
      )
    );
  });
});
