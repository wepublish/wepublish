import {
  NewsletterIssue,
  NewsletterIssueProps,
} from '../../lib/components/newsletter/newsletter-issue';
import {
  NewsletterUnsubscribe,
  NewsletterUnsubscribeProps,
} from '../../lib/components/newsletter/newsletter-unsubscribe';
import { useQueryParams } from '../router-hooks';

export type NewsletterPageOptions = {
  /** Where the reader manages their newsletters. */
  profilePath?: string;
};

const useToken = () => {
  const { token } = useQueryParams();

  return typeof token === 'string' ? token : '';
};

/**
 * `next/pages/newsletter-pages.tsx` for TanStack Start: the unsubscribe link
 * of a newsletter mail, `/newsletter/unsubscribe/$token`. See
 * `newsletterUnsubscribeRoute`.
 */
export const createNewsletterUnsubscribePage = ({
  profilePath,
}: NewsletterPageOptions = {}) =>
  function NewsletterUnsubscribePage(
    props: Omit<NewsletterUnsubscribeProps, 'token' | 'profilePath'>
  ) {
    return (
      <NewsletterUnsubscribe
        {...props}
        token={useToken()}
        profilePath={profilePath}
      />
    );
  };

/** The web version of an issue, `/newsletter/issue/$token`. */
export const createNewsletterIssuePage = ({
  profilePath,
}: NewsletterPageOptions = {}) =>
  function NewsletterIssuePage(
    props: Omit<NewsletterIssueProps, 'token' | 'profilePath'>
  ) {
    return (
      <NewsletterIssue
        {...props}
        token={useToken()}
        profilePath={profilePath}
      />
    );
  };
