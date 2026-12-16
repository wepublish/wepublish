import { ApolloClient } from '@apollo/client';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockOperation, renderWithProviders } from '@wepublish/mocks/website';
import {
  NewsletterUnsubscribeInfoDocument,
  UnsubscribeNewsletterDocument,
} from '@wepublish/website/api';
import { t } from 'i18next';

import {
  NEWSLETTER_TEST_TOKEN,
  NewsletterUnsubscribe,
  prefetchNewsletterUnsubscribe,
} from './newsletter-unsubscribe';

const info = (listName: string | null) =>
  mockOperation(NewsletterUnsubscribeInfoDocument, {
    variables: { token: 'unsubscribe-token' },
    data: {
      __typename: 'Query',
      newsletterUnsubscribeInfo:
        listName === null ? null : (
          { __typename: 'NewsletterUnsubscribeInfo', listName }
        ),
    },
  });

const unsubscribed = (listName: string | null) =>
  mockOperation(UnsubscribeNewsletterDocument, {
    variables: { token: 'unsubscribe-token' },
    data: {
      __typename: 'Mutation',
      unsubscribeNewsletter:
        listName === null ? null : (
          { __typename: 'NewsletterUnsubscribeInfo', listName }
        ),
    },
  });

const submit = () =>
  screen.getByRole('button', { name: t('newsletter.unsubscribe.submit') });

const robots = () =>
  document.querySelector('meta[name="robots"]')?.getAttribute('content');

describe('NewsletterUnsubscribe', () => {
  // Mail scanners open every link of a mail. No mock answers the mutation,
  // so calling it fails the test.
  it('names the list and changes nothing before the button is pressed', async () => {
    renderWithProviders(<NewsletterUnsubscribe token="unsubscribe-token" />, {
      mocks: [info('Morgenpost')],
    });

    expect(
      await screen.findByText(
        t('newsletter.unsubscribe.question', { listName: 'Morgenpost' })
      )
    ).toBeInTheDocument();
    expect(submit()).toBeEnabled();
  });

  it('unsubscribes with the button and says so', async () => {
    const user = userEvent.setup();
    renderWithProviders(<NewsletterUnsubscribe token="unsubscribe-token" />, {
      mocks: [info('Morgenpost'), unsubscribed('Morgenpost')],
    });

    await screen.findByText(
      t('newsletter.unsubscribe.question', { listName: 'Morgenpost' })
    );
    await user.click(submit());

    expect(
      await screen.findByText(
        t('newsletter.unsubscribe.done', { listName: 'Morgenpost' })
      )
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: t('newsletter.unsubscribe.manage') })
    ).toHaveAttribute('href', '/profile');
    expect(
      screen.queryByRole('button', {
        name: t('newsletter.unsubscribe.submit'),
      })
    ).toBeNull();
  });

  it('explains a broken link and points to the profile', async () => {
    renderWithProviders(
      <NewsletterUnsubscribe
        token="unsubscribe-token"
        profilePath="/konto"
      />,
      { mocks: [info(null)] }
    );

    expect(
      await screen.findByRole('heading', {
        name: t('newsletter.brokenLink.title'),
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: t('newsletter.brokenLink.manage') })
    ).toHaveAttribute('href', '/konto');
    expect(
      screen.queryByRole('button', {
        name: t('newsletter.unsubscribe.submit'),
      })
    ).toBeNull();
  });

  it('explains a link that broke before the button was pressed', async () => {
    const user = userEvent.setup();
    renderWithProviders(<NewsletterUnsubscribe token="unsubscribe-token" />, {
      mocks: [info('Morgenpost'), unsubscribed(null)],
    });

    await screen.findByText(
      t('newsletter.unsubscribe.question', { listName: 'Morgenpost' })
    );
    await user.click(submit());

    expect(
      await screen.findByRole('heading', {
        name: t('newsletter.brokenLink.title'),
      })
    ).toBeInTheDocument();
  });

  it('says why unsubscribing failed and keeps the button', async () => {
    const user = userEvent.setup();
    renderWithProviders(<NewsletterUnsubscribe token="unsubscribe-token" />, {
      mocks: [
        info('Morgenpost'),
        mockOperation(UnsubscribeNewsletterDocument, {
          variables: { token: 'unsubscribe-token' },
          errors: [{ message: 'Service unavailable' }],
        }),
      ],
    });

    await screen.findByText(
      t('newsletter.unsubscribe.question', { listName: 'Morgenpost' })
    );
    await user.click(submit());

    expect(await screen.findByText('Service unavailable')).toBeInTheDocument();
    expect(submit()).toBeEnabled();
  });

  it('keeps search engines away', async () => {
    renderWithProviders(<NewsletterUnsubscribe token="unsubscribe-token" />, {
      mocks: [info('Morgenpost')],
    });

    await screen.findByText(
      t('newsletter.unsubscribe.question', { listName: 'Morgenpost' })
    );
    expect(robots()).toBe('noindex');
  });

  // The link of a test mail. No mock answers anything: any API call fails.
  describe('of a test mail', () => {
    it('explains the link and changes nothing with the button', async () => {
      const user = userEvent.setup();
      renderWithProviders(
        <NewsletterUnsubscribe token={NEWSLETTER_TEST_TOKEN} />
      );

      expect(
        screen.getByText(t('newsletter.unsubscribe.testNotice'))
      ).toBeInTheDocument();

      await user.click(submit());

      expect(
        screen.getByText(t('newsletter.unsubscribe.testDone'))
      ).toBeInTheDocument();
      expect(robots()).toBe('noindex');
    });
  });
});

describe('prefetchNewsletterUnsubscribe', () => {
  it('fetches what the page shows, never the unsubscribe', async () => {
    const query = vi.fn().mockResolvedValue({ data: {} });
    const mutate = vi.fn();

    await prefetchNewsletterUnsubscribe(
      { query, mutate } as unknown as ApolloClient,
      'unsubscribe-token'
    );

    expect(query).toHaveBeenCalledWith({
      query: NewsletterUnsubscribeInfoDocument,
      variables: { token: 'unsubscribe-token' },
    });
    expect(mutate).not.toHaveBeenCalled();
  });

  it('fetches nothing for the link of a test mail', async () => {
    const query = vi.fn();

    await prefetchNewsletterUnsubscribe(
      { query } as unknown as ApolloClient,
      NEWSLETTER_TEST_TOKEN
    );

    expect(query).not.toHaveBeenCalled();
  });
});
