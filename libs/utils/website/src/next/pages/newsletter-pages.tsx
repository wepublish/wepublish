import { ApolloClient } from '@apollo/client';
import {
  NavigationListDocument,
  PeerProfileDocument,
  addClientCacheToProps,
  getApiClient,
} from '@wepublish/website/api';
import { NextPage, NextPageContext } from 'next';
import { ComponentType } from 'react';

import { getApiUrl } from '../../lib/api-url';
import {
  NewsletterIssue,
  prefetchNewsletterIssue,
} from '../../lib/components/newsletter/newsletter-issue';
import {
  NewsletterUnsubscribe,
  prefetchNewsletterUnsubscribe,
} from '../../lib/components/newsletter/newsletter-unsubscribe';

export type NewsletterPageOptions = {
  /** Where the reader manages their newsletters. */
  profilePath?: string;
};

type NewsletterPageProps = { token: string };

/**
 * Rendered per request through `getInitialProps`, never prerendered: every
 * token is a page of its own. `next.config.js` keeps them `no-store`.
 */
const createNewsletterPage = (
  Component: ComponentType<NewsletterPageProps & NewsletterPageOptions>,
  prefetch: (client: ApolloClient, token: string) => Promise<unknown>,
  { profilePath }: NewsletterPageOptions
) => {
  const NewsletterPage: NextPage<NewsletterPageProps> = ({ token }) => (
    <Component
      token={token}
      profilePath={profilePath}
    />
  );

  NewsletterPage.getInitialProps = async (ctx: NextPageContext) => {
    const token = typeof ctx.query.token === 'string' ? ctx.query.token : '';

    if (typeof window !== 'undefined') {
      return { token };
    }

    const client = getApiClient(getApiUrl(), []);

    await Promise.all([
      prefetch(client, token),
      client.query({ query: NavigationListDocument }),
      client.query({ query: PeerProfileDocument }),
    ]);

    return addClientCacheToProps(client, { token });
  };

  return NewsletterPage;
};

/**
 * `pages/newsletter/unsubscribe/[token].tsx`, the unsubscribe link of a
 * newsletter mail. Loading it unsubscribes nobody, only its button does. The
 * token `test` (test mails) is handled by the page and never reaches the api.
 */
export const createNewsletterUnsubscribePage = (
  options: NewsletterPageOptions = {}
) =>
  createNewsletterPage(
    NewsletterUnsubscribe,
    prefetchNewsletterUnsubscribe,
    options
  );

/** `pages/newsletter/issue/[token].tsx`, the web version of an issue. */
export const createNewsletterIssuePage = (
  options: NewsletterPageOptions = {}
) => createNewsletterPage(NewsletterIssue, prefetchNewsletterIssue, options);
