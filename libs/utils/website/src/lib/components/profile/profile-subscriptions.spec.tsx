import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { t } from 'i18next';
import {
  mockInvoice,
  mockInvoiceItem,
  mockMemberPlan,
  mockOperation,
  mockPayment,
  mockPaymentMethod,
  mockSensitiveDataUser,
  mockSubscription,
  renderWithProviders,
} from '@wepublish/mocks/website';
import {
  CancelMyGiftCodeDocument,
  CheckInvoiceStatusDocument,
  FeaturesDocument,
  FullInvoiceFragment,
  FullMyGiftCodeFragment,
  FullSubscriptionFragment,
  GiftCodeStatus,
  MyGiftCodesDocument,
  PayGiftCodeDocument,
  PaymentState,
  InvoicesDocument,
  ProductType,
  SubscriptionDeactivationReason,
  SubscriptionsDocument,
} from '@wepublish/website/api';

import { ProfileSubscriptions } from './profile-subscriptions';

const mocks = (
  features: string[],
  subscriptions: FullSubscriptionFragment[] = [],
  invoices: FullInvoiceFragment[] = [],
  giftCodes: FullMyGiftCodeFragment[] = []
) => [
  {
    request: { query: MyGiftCodesDocument },
    result: { data: { myGiftCodes: giftCodes } },
    maxUsageCount: Number.POSITIVE_INFINITY,
  },
  {
    request: { query: FeaturesDocument },
    result: { data: { features } },
    maxUsageCount: Number.POSITIVE_INFINITY,
  },
  {
    request: { query: SubscriptionsDocument },
    result: { data: { userSubscriptions: subscriptions } },
    maxUsageCount: Number.POSITIVE_INFINITY,
  },
  {
    request: { query: InvoicesDocument },
    result: { data: { userInvoices: invoices } },
    maxUsageCount: Number.POSITIVE_INFINITY,
  },
  ...invoices.map(invoice => ({
    request: {
      query: CheckInvoiceStatusDocument,
      variables: { id: invoice.id },
    },
    result: { data: { checkInvoiceStatus: invoice } },
    maxUsageCount: Number.POSITIVE_INFINITY,
  })),
];

const renderWith = (
  features: string[],
  subscriptions?: FullSubscriptionFragment[]
) =>
  renderWithProviders(<ProfileSubscriptions />, {
    mocks: mocks(features, subscriptions),
  });

// ended, so it only shows where ended ones are listed too
const donation = mockSubscription({
  id: 'donation',
  memberPlan: mockMemberPlan({
    name: 'Spende monatlich',
    productType: ProductType.Donation,
  }),
  isActive: false,
  paidUntil: '2026-01-01T00:00:00.000Z',
  deactivation: {
    __typename: 'SubscriptionDeactivation',
    date: '2026-01-01T00:00:00.000Z',
    reason: SubscriptionDeactivationReason.UserSelfDeactivated,
  },
}) as FullSubscriptionFragment;

const activeSubscription = mockSubscription({
  id: 'active',
  memberPlan: mockMemberPlan({
    name: 'Mitgliedschaft',
    productType: ProductType.Subscription,
  }),
  isActive: true,
  deactivation: null,
}) as FullSubscriptionFragment;

describe('ProfileSubscriptions', () => {
  it('shows subscriptions and invoices as one history when the medium has it', async () => {
    renderWith(['profile-subscription-history']);

    expect(
      await screen.findByRole('heading', { name: 'Abos und Rechnungen' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Aktive Abos' })
    ).not.toBeInTheDocument();
  });

  it('lists donations in a history of their own, ended ones included', async () => {
    renderWith(['profile-subscription-history'], [donation]);

    const heading = await screen.findByRole('heading', {
      name: 'Spenden und Rechnungen',
    });
    const section = heading.parentElement as HTMLElement;

    expect(
      within(section).getByRole('button', { name: 'Beendete Spenden (1)' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Aktive Spenden' })
    ).not.toBeInTheDocument();
  });

  it('links to another subscription at the url the medium sets', async () => {
    renderWithProviders(
      <ProfileSubscriptions subscribeAnotherUrl="/upgrade" />,
      {
        mocks: mocks([], [activeSubscription]),
      }
    );

    expect(
      await screen.findByRole('link', { name: 'Anderes Abo lösen' })
    ).toHaveAttribute('href', '/upgrade');
  });

  it('links to another subscription at /mitmachen by default', async () => {
    renderWith([], [activeSubscription]);

    expect(
      await screen.findByRole('link', { name: 'Anderes Abo lösen' })
    ).toHaveAttribute('href', '/mitmachen');
  });

  it('shows the subscription cards otherwise', async () => {
    renderWith([]);

    expect(
      await screen.findByRole('heading', { name: 'Aktive Abos' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Abos und Rechnungen' })
    ).not.toBeInTheDocument();
  });

  describe('redeeming a gift code', () => {
    const redeemButton = () =>
      screen.queryByRole('button', { name: t('giftCode.redeem.open') });

    it('offers it beside subscribing when the medium sells gift codes', async () => {
      const user = userEvent.setup();
      renderWithProviders(<ProfileSubscriptions />, {
        mocks: mocks(['gift-codes']),
        user: mockSensitiveDataUser(),
      });

      await user.click(
        await screen.findByRole('button', { name: t('giftCode.redeem.open') })
      );

      expect(
        await screen.findByRole('dialog', { name: t('giftCode.redeem.title') })
      ).toBeInTheDocument();
      expect(
        screen.getByLabelText(t('giftCode.redeem.code'))
      ).toBeInTheDocument();
    });

    it('is not offered without gift codes', async () => {
      renderWith([]);

      await screen.findByRole('heading', { name: 'Aktive Abos' });

      expect(redeemButton()).not.toBeInTheDocument();
    });
  });

  it('lists an open gift code invoice under the open invoices, named after what was bought', async () => {
    const giftInvoice = mockInvoice({
      id: 'gift-invoice',
      subscription: null,
      paidAt: null,
      total: 19000,
      items: [mockInvoiceItem({ name: 'Geschenk Abo Plus', amount: 19000 })],
    });

    renderWithProviders(<ProfileSubscriptions />, {
      mocks: mocks([], [], [giftInvoice]),
      user: mockSensitiveDataUser(),
    });

    expect(
      await screen.findByRole('heading', { name: t('invoice.openInvoices') })
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        t('invoice.forPlan', { plan: 'Geschenk Abo Plus' }),
        { exact: false }
      )
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: t('invoice.payNow') })
    ).not.toBeInTheDocument();
  });

  describe('gift codes', () => {
    const card = mockPaymentMethod({ id: 'pm-card', slug: 'stripe' });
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
        paymentMethods: [card],
      },
      ...overrides,
    });

    it('lists the gift codes that are not paid or not redeemed yet', async () => {
      renderWithProviders(<ProfileSubscriptions />, {
        mocks: mocks(
          ['gift-codes'],
          [],
          [],
          [
            giftCode('Geschenk Abo Plus', { recipientName: 'Ursula' }),
            giftCode('Geschenk Basis-Abo', {
              status: GiftCodeStatus.Issued,
              paid: true,
              code: 'ABCD-EFGH-JKMN',
              issuedAt: '2026-11-01T00:00:00.000Z',
              expiresAt: '2027-11-01T00:00:00.000Z',
            }),
            giftCode('Geschenk Gönner-Abo', {
              status: GiftCodeStatus.Redeemed,
              paid: true,
              code: 'ZZZZ-ZZZZ-ZZZZ',
            }),
          ]
        ),
        user: mockSensitiveDataUser(),
      });

      expect(
        await screen.findByRole('heading', {
          name: t('giftCode.profile.title'),
        })
      ).toBeInTheDocument();
      expect(screen.getByText('Geschenk Abo Plus')).toBeInTheDocument();
      expect(
        screen.getByText(t('giftCode.profile.forRecipient', { name: 'Ursula' }))
      ).toBeInTheDocument();
      expect(
        screen.getByText(t('giftCode.profile.unpaid'))
      ).toBeInTheDocument();
      expect(screen.getByText('ABCD-EFGH-JKMN')).toBeInTheDocument();
      expect(screen.queryByText('Geschenk Gönner-Abo')).not.toBeInTheDocument();
    });

    it('pays an unpaid gift code with the method it was ordered with', async () => {
      const user = userEvent.setup();
      const unpaid = giftCode('Geschenk Abo Plus', { paymentMethod: card });
      renderWithProviders(<ProfileSubscriptions />, {
        mocks: [
          ...mocks(['gift-codes'], [], [], [unpaid]),
          mockOperation(PayGiftCodeDocument, {
            variables: {
              id: unpaid.id,
              paymentMethodId: card.id,
              successURL: `${window.location.origin}/profile?${new URLSearchParams({ info: t('giftCode.profile.paymentThanks') })}`,
              failureURL: `${window.location.origin}/profile`,
            },
            data: {
              __typename: 'Mutation',
              payGiftCode: mockPayment({ state: PaymentState.Paid }),
            },
          }),
        ],
        user: mockSensitiveDataUser(),
      });

      await user.click(
        await screen.findByRole('button', { name: t('invoice.payNow') })
      );

      await waitFor(() => expect(window.location.search).toContain('info='));
      window.history.replaceState(null, '', '/');
    });

    it('points to the invoice instead of paying a gift ordered by invoice', async () => {
      renderWithProviders(<ProfileSubscriptions />, {
        mocks: mocks(
          ['gift-codes'],
          [],
          [],
          [
            giftCode('Geschenk Abo Plus', {
              paymentMethod: mockPaymentMethod({ slug: 'bexio-invoice' }),
            }),
          ]
        ),
        user: mockSensitiveDataUser(),
      });

      expect(
        await screen.findByText(t('invoice.bexioWarning'))
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: t('invoice.payNow') })
      ).not.toBeInTheDocument();
    });

    it('leaves gift invoices to the gift code list', async () => {
      const giftInvoice = mockInvoice({
        id: 'gift-invoice',
        subscription: null,
        paidAt: null,
        items: [mockInvoiceItem({ name: 'Geschenk Abo Plus' })],
      });
      renderWithProviders(<ProfileSubscriptions />, {
        mocks: mocks(
          ['gift-codes'],
          [],
          [giftInvoice],
          [giftCode('Geschenk Abo Plus')]
        ),
        user: mockSensitiveDataUser(),
      });

      await screen.findByRole('heading', { name: t('giftCode.profile.title') });

      expect(
        screen.queryByRole('heading', { name: t('invoice.openInvoices') })
      ).not.toBeInTheDocument();
    });

    it('cancels an unpaid gift code once the buyer confirms', async () => {
      const user = userEvent.setup();
      const cancel = vi.fn(() => ({
        data: {
          __typename: 'Mutation',
          cancelMyGiftCode: {
            __typename: 'GiftCode',
            id: 'Geschenk Abo Plus',
            status: GiftCodeStatus.Canceled,
          },
        },
      }));
      renderWithProviders(<ProfileSubscriptions />, {
        mocks: [
          ...mocks(['gift-codes'], [], [], [giftCode('Geschenk Abo Plus')]),
          {
            request: {
              query: CancelMyGiftCodeDocument,
              variables: { id: 'Geschenk Abo Plus' },
            },
            result: cancel,
          },
        ],
        user: mockSensitiveDataUser(),
      });

      await user.click(
        await screen.findByRole('button', {
          name: t('giftCode.profile.cancel'),
        })
      );

      const dialog = await screen.findByRole('dialog', {
        name: t('giftCode.profile.cancelTitle'),
      });
      expect(cancel).not.toHaveBeenCalled();

      await user.click(
        within(dialog).getByRole('button', {
          name: t('giftCode.profile.cancel'),
        })
      );

      await waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
    });

    it('offers no cancel for a paid gift code', async () => {
      renderWithProviders(<ProfileSubscriptions />, {
        mocks: mocks(
          ['gift-codes'],
          [],
          [],
          [
            giftCode('Geschenk Basis-Abo', {
              status: GiftCodeStatus.Issued,
              paid: true,
              code: 'ABCD-EFGH-JKMN',
            }),
          ]
        ),
        user: mockSensitiveDataUser(),
      });

      await screen.findByText('ABCD-EFGH-JKMN');

      expect(
        screen.queryByRole('button', { name: t('giftCode.profile.cancel') })
      ).not.toBeInTheDocument();
    });

    it('links to the past gift codes once there are any', async () => {
      renderWithProviders(<ProfileSubscriptions />, {
        mocks: mocks(
          ['gift-codes'],
          [],
          [],
          [
            giftCode('Geschenk Gönner-Abo', {
              status: GiftCodeStatus.Redeemed,
              paid: true,
            }),
          ]
        ),
        user: mockSensitiveDataUser(),
      });

      expect(
        await screen.findByRole('link', {
          name: t('giftCode.profile.showPast'),
        })
      ).toHaveAttribute('href', '/profile/gift-codes');
    });

    it('does not link to past gift codes while every code is open', async () => {
      const { client } = renderWithProviders(<ProfileSubscriptions />, {
        mocks: mocks(['gift-codes'], [], [], [giftCode('Geschenk Abo Plus')]),
        user: mockSensitiveDataUser(),
      });

      await waitFor(() =>
        expect(
          client.readQuery({ query: MyGiftCodesDocument })?.myGiftCodes
        ).toHaveLength(1)
      );

      expect(
        screen.queryByRole('link', { name: t('giftCode.profile.showPast') })
      ).not.toBeInTheDocument();
    });

    it('shows no gift code section when every code is redeemed and paid', async () => {
      const { client } = renderWithProviders(<ProfileSubscriptions />, {
        mocks: mocks(
          ['gift-codes'],
          [],
          [],
          [
            giftCode('Geschenk Gönner-Abo', {
              status: GiftCodeStatus.Redeemed,
              paid: true,
              code: 'ZZZZ-ZZZZ-ZZZZ',
            }),
          ]
        ),
        user: mockSensitiveDataUser(),
      });

      await waitFor(() =>
        expect(
          client.readQuery({ query: MyGiftCodesDocument })?.myGiftCodes
        ).toHaveLength(1)
      );

      expect(
        screen.queryByRole('heading', { name: t('giftCode.profile.title') })
      ).not.toBeInTheDocument();
    });

    it('shows no gift code section without gift codes', async () => {
      const { client } = renderWithProviders(<ProfileSubscriptions />, {
        mocks: mocks(['gift-codes'], [], [], []),
        user: mockSensitiveDataUser(),
      });

      await waitFor(() =>
        expect(
          client.readQuery({ query: MyGiftCodesDocument })?.myGiftCodes
        ).toEqual([])
      );

      expect(
        screen.queryByRole('heading', { name: t('giftCode.profile.title') })
      ).not.toBeInTheDocument();
    });

    it('lists none without gift codes', async () => {
      renderWithProviders(<ProfileSubscriptions />, {
        mocks: mocks([], [], [], [giftCode('Geschenk Abo Plus')]),
        user: mockSensitiveDataUser(),
      });

      await screen.findByRole('heading', { name: 'Aktive Abos' });

      expect(
        screen.queryByRole('heading', { name: t('giftCode.profile.title') })
      ).not.toBeInTheDocument();
    });
  });
});
