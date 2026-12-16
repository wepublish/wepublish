import { prefetchNewsletterIssue } from '../../lib/components/newsletter/newsletter-issue';
import { prefetchNewsletterUnsubscribe } from '../../lib/components/newsletter/newsletter-unsubscribe';
import {
  createNewsletterIssuePage,
  createNewsletterUnsubscribePage,
  NewsletterPageOptions,
} from '../pages/newsletter-pages';
import { ApolloRouterContext } from './shared';

type NewsletterLoaderArgs = {
  context: ApolloRouterContext;
  params: { token: string };
};

/**
 * `pages/newsletter/unsubscribe/[token].tsx`. The loader only reads: the
 * button unsubscribes, in the browser. The token `test` (test mails) never
 * reaches the api. A page per token, so the app's `src/start.ts` keeps
 * `/newsletter/unsubscribe` `no-store`.
 */
export const newsletterUnsubscribeRoute = (
  options: NewsletterPageOptions = {}
) => ({
  loader: ({
    context: { apolloClient },
    params: { token },
  }: NewsletterLoaderArgs) =>
    prefetchNewsletterUnsubscribe(apolloClient, token),
  component: createNewsletterUnsubscribePage(options),
});

/**
 * `pages/newsletter/issue/[token].tsx`, the web version of an issue. Keep
 * `/newsletter/issue` `no-store` in the app's `src/start.ts`.
 */
export const newsletterIssueRoute = (options: NewsletterPageOptions = {}) => ({
  loader: ({
    context: { apolloClient },
    params: { token },
  }: NewsletterLoaderArgs) => prefetchNewsletterIssue(apolloClient, token),
  component: createNewsletterIssuePage(options),
});
