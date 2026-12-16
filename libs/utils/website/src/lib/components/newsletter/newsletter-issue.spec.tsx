import { ApolloClient } from '@apollo/client';
import { screen } from '@testing-library/react';
import { mockOperation, renderWithProviders } from '@wepublish/mocks/website';
import { NewsletterWebVersionDocument } from '@wepublish/website/api';
import { t } from 'i18next';

import {
  NEWSLETTER_ISSUE_SANDBOX,
  NewsletterIssue,
  prefetchNewsletterIssue,
} from './newsletter-issue';

const ISSUE =
  '<!DOCTYPE html><html><head><title>Morgenpost</title></head><body><a href="https://example.com">Weiterlesen</a></body></html>';

const webVersion = (html: string | null) =>
  mockOperation(NewsletterWebVersionDocument, {
    variables: { token: 'issue-token' },
    data: { __typename: 'Query', newsletterWebVersion: html },
  });

const frame = () =>
  screen.findByTitle(
    t('newsletter.issue.frameTitle')
  ) as Promise<HTMLIFrameElement>;

describe('NewsletterIssue', () => {
  it('shows the issue in a frame whose links open in a new tab', async () => {
    renderWithProviders(<NewsletterIssue token="issue-token" />, {
      mocks: [webVersion(ISSUE)],
    });

    expect((await frame()).getAttribute('srcdoc')).toBe(
      '<!DOCTYPE html><html><head><base target="_blank"><title>Morgenpost</title></head><body><a href="https://example.com">Weiterlesen</a></body></html>'
    );
  });

  // Same origin without scripts: the page can measure the frame, the issue
  // can run nothing, and its links may open tabs that are not sandboxed.
  it('runs no script of the issue', async () => {
    renderWithProviders(<NewsletterIssue token="issue-token" />, {
      mocks: [webVersion(ISSUE)],
    });

    const sandbox = (await frame()).getAttribute('sandbox')?.split(' ');

    expect(sandbox).toEqual([
      'allow-same-origin',
      'allow-popups',
      'allow-popups-to-escape-sandbox',
    ]);
    expect(sandbox).toEqual(NEWSLETTER_ISSUE_SANDBOX.split(' '));
    expect(sandbox).not.toContain('allow-scripts');
  });

  it('explains a broken link and points to the profile', async () => {
    renderWithProviders(<NewsletterIssue token="issue-token" />, {
      mocks: [webVersion(null)],
    });

    expect(
      await screen.findByRole('heading', {
        name: t('newsletter.brokenLink.title'),
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: t('newsletter.brokenLink.manage') })
    ).toHaveAttribute('href', '/profile');
    expect(screen.queryByTitle(t('newsletter.issue.frameTitle'))).toBeNull();
  });

  it('keeps search engines away', async () => {
    renderWithProviders(<NewsletterIssue token="issue-token" />, {
      mocks: [webVersion(ISSUE)],
    });

    await frame();

    expect(
      document.querySelector('meta[name="robots"]')?.getAttribute('content')
    ).toBe('noindex');
  });
});

describe('prefetchNewsletterIssue', () => {
  it('fetches the web version of the issue', async () => {
    const query = vi.fn().mockResolvedValue({ data: {} });

    await prefetchNewsletterIssue(
      { query } as unknown as ApolloClient,
      'issue-token'
    );

    expect(query).toHaveBeenCalledWith({
      query: NewsletterWebVersionDocument,
      variables: { token: 'issue-token' },
    });
  });
});
