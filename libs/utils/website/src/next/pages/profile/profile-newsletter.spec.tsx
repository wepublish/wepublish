import { screen, waitFor } from '@testing-library/react';
import {
  mockMyNewsletterList,
  mockOperation,
  renderWithProviders,
} from '@wepublish/mocks/website';
import {
  ConfirmNewsletterSubscriptionDocument,
  FeaturesDocument,
  MyNewsletterListsDocument,
} from '@wepublish/website/api';
import { t } from 'i18next';

import { RoutedProfileNewsletter } from './profile-newsletter';

const list = mockMyNewsletterList({ id: 'morning', name: 'Morgenbriefing' });

const mocks = [
  mockOperation(FeaturesDocument, {
    data: { __typename: 'Query', features: ['newsletter-lists'] },
  }),
  mockOperation(MyNewsletterListsDocument, {
    data: { __typename: 'Query', myNewsletterLists: [list] },
    maxUsageCount: Number.POSITIVE_INFINITY,
  }),
];

describe('RoutedProfileNewsletter', () => {
  it('confirms the token of the mail link and takes it out of the address', async () => {
    const { router } = renderWithProviders(<RoutedProfileNewsletter />, {
      mocks: [
        ...mocks,
        mockOperation(ConfirmNewsletterSubscriptionDocument, {
          variables: { token: 'confirm-token' },
          data: {
            __typename: 'Mutation',
            confirmNewsletterSubscription: [list],
          },
        }),
      ],
      router: {
        pathname: '/profile',
        query: {
          confirmNewsletter: 'confirm-token',
          jwt: 'login-jwt',
          utm_source: 'mail',
        },
      },
    });

    expect(
      await screen.findByText(t('newsletter.confirmed'))
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(
        { pathname: '/profile', query: { utm_source: 'mail' } },
        undefined,
        { shallow: true }
      )
    );
  });

  it('leaves the address alone without a token', async () => {
    const { router } = renderWithProviders(<RoutedProfileNewsletter />, {
      mocks,
      router: { pathname: '/profile', query: { utm_source: 'mail' } },
    });

    expect(
      await screen.findByRole('switch', { name: 'Morgenbriefing' })
    ).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });
});
