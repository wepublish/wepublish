import { screen } from '@testing-library/react';
import { mockOperation, renderWithProviders } from '@wepublish/mocks/website';
import {
  NewsletterUnsubscribeInfoDocument,
  NewsletterWebVersionDocument,
} from '@wepublish/website/api';
import { t } from 'i18next';

import {
  createNewsletterIssuePage,
  createNewsletterUnsubscribePage,
} from './newsletter-pages';

const { params } = vi.hoisted(() => ({
  params: { current: {} as Record<string, string> },
}));

vi.mock('../router-hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useQueryParams: () => params.current,
}));

describe('createNewsletterUnsubscribePage', () => {
  it('asks about the list of the token in the address', async () => {
    params.current = { token: 'unsubscribe-token' };
    const Page = createNewsletterUnsubscribePage();

    renderWithProviders(<Page />, {
      mocks: [
        mockOperation(NewsletterUnsubscribeInfoDocument, {
          variables: { token: 'unsubscribe-token' },
          data: {
            __typename: 'Query',
            newsletterUnsubscribeInfo: {
              __typename: 'NewsletterUnsubscribeInfo',
              listName: 'Morgenpost',
            },
          },
        }),
      ],
    });

    expect(
      await screen.findByText(
        t('newsletter.unsubscribe.question', { listName: 'Morgenpost' })
      )
    ).toBeInTheDocument();
  });

  it('links a broken token to the profile it is given', async () => {
    params.current = { token: 'unsubscribe-token' };
    const Page = createNewsletterUnsubscribePage({ profilePath: '/konto' });

    renderWithProviders(<Page />, {
      mocks: [
        mockOperation(NewsletterUnsubscribeInfoDocument, {
          variables: { token: 'unsubscribe-token' },
          data: { __typename: 'Query', newsletterUnsubscribeInfo: null },
        }),
      ],
    });

    expect(
      await screen.findByRole('link', {
        name: t('newsletter.brokenLink.manage'),
      })
    ).toHaveAttribute('href', '/konto');
  });
});

describe('createNewsletterIssuePage', () => {
  it('shows the issue of the token in the address', async () => {
    params.current = { token: 'issue-token' };
    const Page = createNewsletterIssuePage();

    renderWithProviders(<Page />, {
      mocks: [
        mockOperation(NewsletterWebVersionDocument, {
          variables: { token: 'issue-token' },
          data: {
            __typename: 'Query',
            newsletterWebVersion: '<html><body>Ausgabe</body></html>',
          },
        }),
      ],
    });

    expect(
      await screen.findByTitle(t('newsletter.issue.frameTitle'))
    ).toHaveAttribute(
      'srcdoc',
      '<html><head><base target="_blank"></head><body>Ausgabe</body></html>'
    );
  });
});
