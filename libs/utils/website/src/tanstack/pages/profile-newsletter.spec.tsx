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

const { query, replaceSearch } = vi.hoisted(() => ({
  query: { current: {} as Record<string, string> },
  replaceSearch: vi.fn(),
}));

vi.mock('../router-hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useQueryParams: () => query.current,
  useReplaceSearch: () => replaceSearch,
}));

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
  beforeEach(() => {
    query.current = {};
    replaceSearch.mockReset();
  });

  it('confirms the token of the mail link and takes it out of the address', async () => {
    query.current = {
      confirmNewsletter: 'confirm-token',
      jwt: 'login-jwt',
      utm_source: 'mail',
    };

    renderWithProviders(<RoutedProfileNewsletter />, {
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
    });

    expect(
      await screen.findByText(t('newsletter.confirmed'))
    ).toBeInTheDocument();
    await waitFor(() => expect(replaceSearch).toHaveBeenCalledTimes(1));

    const [updater, options] = replaceSearch.mock.calls[0];
    expect(updater(query.current)).toEqual({ utm_source: 'mail' });
    expect(options).toEqual({ resetScroll: false });
  });

  it('leaves the address alone without a token', async () => {
    renderWithProviders(<RoutedProfileNewsletter />, { mocks });

    expect(
      await screen.findByRole('switch', { name: 'Morgenbriefing' })
    ).toBeInTheDocument();
    expect(replaceSearch).not.toHaveBeenCalled();
  });
});
