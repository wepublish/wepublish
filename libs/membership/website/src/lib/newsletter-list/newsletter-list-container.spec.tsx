import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  mockMyNewsletterList,
  mockOperation,
  renderWithProviders,
} from '@wepublish/mocks/website';
import {
  MyNewsletterListsDocument,
  NewsletterListUserStatus,
  SubscribeToNewsletterListDocument,
  UnsubscribeFromNewsletterListDocument,
} from '@wepublish/website/api';
import { t } from 'i18next';

import { NewsletterListContainer } from './newsletter-list-container';

const morning = mockMyNewsletterList({
  id: 'morning',
  name: 'Morgenbriefing',
  status: NewsletterListUserStatus.NotSubscribed,
});

const culture = mockMyNewsletterList({
  id: 'culture',
  name: 'Kulturtipps',
  status: NewsletterListUserStatus.Subscribed,
});

const lists = mockOperation(MyNewsletterListsDocument, {
  data: { __typename: 'Query', myNewsletterLists: [morning, culture] },
});

describe('NewsletterListContainer', () => {
  it("shows the reader's newsletters", async () => {
    renderWithProviders(<NewsletterListContainer />, { mocks: [lists] });

    expect(
      await screen.findByRole('switch', { name: 'Morgenbriefing' })
    ).not.toBeChecked();
    expect(screen.getByRole('switch', { name: 'Kulturtipps' })).toBeChecked();
  });

  it('subscribes to a newsletter and shows the new state', async () => {
    const user = userEvent.setup();
    renderWithProviders(<NewsletterListContainer />, {
      mocks: [
        lists,
        mockOperation(SubscribeToNewsletterListDocument, {
          variables: { listId: 'morning' },
          data: {
            __typename: 'Mutation',
            subscribeToNewsletterList: {
              ...morning,
              status: NewsletterListUserStatus.Pending,
            },
          },
        }),
      ],
    });

    await user.click(
      await screen.findByRole('switch', { name: 'Morgenbriefing' })
    );

    expect(
      await screen.findByText(t('newsletter.pendingConfirmation'))
    ).toBeInTheDocument();
    expect(
      screen.getByRole('switch', { name: 'Morgenbriefing' })
    ).toBeChecked();
  });

  it('unsubscribes from a newsletter', async () => {
    const user = userEvent.setup();
    renderWithProviders(<NewsletterListContainer />, {
      mocks: [
        lists,
        mockOperation(UnsubscribeFromNewsletterListDocument, {
          variables: { listId: 'culture' },
          data: {
            __typename: 'Mutation',
            unsubscribeFromNewsletterList: {
              ...culture,
              status: NewsletterListUserStatus.NotSubscribed,
            },
          },
        }),
      ],
    });

    await user.click(
      await screen.findByRole('switch', { name: 'Kulturtipps' })
    );

    await vi.waitFor(() =>
      expect(
        screen.getByRole('switch', { name: 'Kulturtipps' })
      ).not.toBeChecked()
    );
  });

  it('says why a sign-up failed', async () => {
    const user = userEvent.setup();
    renderWithProviders(<NewsletterListContainer />, {
      mocks: [
        lists,
        mockOperation(SubscribeToNewsletterListDocument, {
          variables: { listId: 'morning' },
          errors: [{ message: 'This newsletter is locked.' }],
        }),
      ],
    });

    await user.click(
      await screen.findByRole('switch', { name: 'Morgenbriefing' })
    );

    expect(
      await screen.findByText('This newsletter is locked.')
    ).toBeInTheDocument();
  });
});
