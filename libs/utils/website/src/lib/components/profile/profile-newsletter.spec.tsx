import { ApolloClient } from '@apollo/client';
import { screen, waitFor } from '@testing-library/react';
import {
  mockMyNewsletterList,
  mockOperation,
  mockSensitiveDataUser,
  renderWithProviders,
} from '@wepublish/mocks/website';
import {
  ConfirmNewsletterSubscriptionDocument,
  FeaturesDocument,
  FullMyNewsletterListFragment,
  MyNewsletterListsDocument,
} from '@wepublish/website/api';
import { t } from 'i18next';

import {
  prefetchProfileNewsletter,
  ProfileNewsletter,
  ProfileNewsletterProps,
} from './profile-newsletter';

const list = mockMyNewsletterList({ id: 'morning', name: 'Morgenbriefing' });

const features = (enabled = true) =>
  mockOperation(FeaturesDocument, {
    data: {
      __typename: 'Query',
      features: enabled ? ['newsletter-lists'] : ['gift-codes'],
    },
  });

const lists = (myNewsletterLists: FullMyNewsletterListFragment[] = [list]) =>
  mockOperation(MyNewsletterListsDocument, {
    data: { __typename: 'Query', myNewsletterLists },
    maxUsageCount: Number.POSITIVE_INFINITY,
  });

const confirmed = mockOperation(ConfirmNewsletterSubscriptionDocument, {
  variables: { token: 'confirm-token' },
  data: { __typename: 'Mutation', confirmNewsletterSubscription: [list] },
});

const confirmFailed = mockOperation(ConfirmNewsletterSubscriptionDocument, {
  variables: { token: 'confirm-token' },
  errors: [
    { message: 'The newsletter confirmation link is invalid or has expired.' },
  ],
});

const renderSection = (
  mocks: NonNullable<Parameters<typeof renderWithProviders>[1]>['mocks'],
  props: ProfileNewsletterProps = {}
) =>
  renderWithProviders(<ProfileNewsletter {...props} />, {
    mocks,
    user: mockSensitiveDataUser({ email: 'anna@example.com' }),
  });

describe('ProfileNewsletter', () => {
  it('shows the newsletters the reader can choose from', async () => {
    renderSection([features(), lists()]);

    expect(
      await screen.findByRole('heading', { name: t('newsletter.title') })
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('switch', { name: 'Morgenbriefing' })
    ).toBeChecked();
  });

  it('explains what the newsletters are and where they are sent', async () => {
    renderSection([features(), lists()]);

    expect(
      await screen.findByText(
        `${t('newsletter.intro')} ${t('newsletter.recipient', {
          email: 'anna@example.com',
        })}`
      )
    ).toBeInTheDocument();
  });

  it('shows nothing without newsletter lists', async () => {
    const { container } = renderSection([features(), lists([])]);

    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  // No mock answers the lists or the confirmation: asking for them fails.
  it('shows nothing and asks for nothing while the feature is off', async () => {
    const onConfirmTokenUsed = vi.fn();
    const { container } = renderSection([features(false)], {
      confirmToken: 'confirm-token',
      onConfirmTokenUsed,
    });

    await new Promise(resolve => setTimeout(resolve, 50));

    expect(container).toBeEmptyDOMElement();
    expect(onConfirmTokenUsed).not.toHaveBeenCalled();
  });

  it('confirms the double opt-in from the mail link, once', async () => {
    const onConfirmTokenUsed = vi.fn();
    renderSection([features(), lists(), confirmed], {
      confirmToken: 'confirm-token',
      onConfirmTokenUsed,
    });

    expect(
      await screen.findByText(t('newsletter.confirmed'))
    ).toBeInTheDocument();
    await waitFor(() => expect(onConfirmTokenUsed).toHaveBeenCalledTimes(1));
  });

  it('shows why a confirmation link did not work', async () => {
    const onConfirmTokenUsed = vi.fn();
    renderSection([features(), lists(), confirmFailed], {
      confirmToken: 'confirm-token',
      onConfirmTokenUsed,
    });

    expect(
      await screen.findByText(
        'The newsletter confirmation link is invalid or has expired.'
      )
    ).toBeInTheDocument();
    await waitFor(() => expect(onConfirmTokenUsed).toHaveBeenCalledTimes(1));
  });
});

describe('prefetchProfileNewsletter', () => {
  const clientAnswering = (features: string[]) => {
    const query = vi.fn(async ({ query }) => ({
      data: query === FeaturesDocument ? { features } : {},
    }));

    return { client: { query } as unknown as ApolloClient, query };
  };

  const queried = (query: ReturnType<typeof clientAnswering>['query']) =>
    query.mock.calls.map(([options]) => options.query);

  it('fetches the newsletter lists when the medium has them', async () => {
    const { client, query } = clientAnswering(['newsletter-lists']);

    await prefetchProfileNewsletter(client);

    expect(queried(query)).toEqual([
      FeaturesDocument,
      MyNewsletterListsDocument,
    ]);
  });

  // The api refuses the lists while the feature is off.
  it('leaves them out otherwise', async () => {
    const { client, query } = clientAnswering(['gift-codes']);

    await prefetchProfileNewsletter(client);

    expect(queried(query)).toEqual([FeaturesDocument]);
  });
});
