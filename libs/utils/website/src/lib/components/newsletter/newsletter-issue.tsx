import { ApolloClient } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { NewsletterWebVersionDocument } from '@wepublish/website/api';
import { useWebsiteBuilder } from '@wepublish/website/builder';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { NewsletterLinkBroken } from './newsletter-link-broken';
import { NewsletterPageHead } from './newsletter-page-head';
import { withLinksInNewTabs } from './newsletter-web-version';

/**
 * No `allow-scripts`: nothing in the issue runs. That is what makes
 * `allow-same-origin` safe — a framed document can only lift its own sandbox
 * with both — and same origin lets the page read the issue's height to size
 * the frame. Links open in new tabs (`withLinksInNewTabs`), which need
 * `allow-popups`, and those tabs are ordinary pages again.
 */
export const NEWSLETTER_ISSUE_SANDBOX =
  'allow-same-origin allow-popups allow-popups-to-escape-sandbox';

export const NewsletterIssueWrapper = styled('section')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(2)};
`;

export const NewsletterIssueFrameElement = styled('iframe')`
  display: block;
  width: 100%;
  height: 80vh;
  border: 0;
`;

export type NewsletterIssueFrameProps = {
  html: string;
  className?: string;
};

export function NewsletterIssueFrame({
  html,
  className,
}: NewsletterIssueFrameProps) {
  const { t } = useTranslation();
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number>();

  const measure = useCallback(() => {
    const issue = frame.current?.contentDocument;

    // Before the issue is in, the frame holds an empty about:blank.
    if (issue?.URL === 'about:srcdoc' && issue.readyState === 'complete') {
      setHeight(issue.documentElement.scrollHeight);
    }
  }, []);

  // The frame may have loaded before hydration, when `onLoad` was not there.
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);

    return () => window.removeEventListener('resize', measure);
  }, [measure]);

  return (
    <NewsletterIssueFrameElement
      ref={frame}
      className={className}
      title={t('newsletter.issue.frameTitle')}
      sandbox={NEWSLETTER_ISSUE_SANDBOX}
      srcDoc={withLinksInNewTabs(html)}
      onLoad={measure}
      style={height ? { height } : undefined}
    />
  );
}

export type NewsletterIssueProps = {
  token: string;
  /** Where the reader manages their newsletters. */
  profilePath?: string;
  className?: string;
};

/**
 * `/newsletter/issue/:token`, the web version of a newsletter issue inside
 * the medium's layout.
 */
export function NewsletterIssue({
  token,
  profilePath = '/profile',
  className,
}: NewsletterIssueProps) {
  const {
    elements: { Alert },
  } = useWebsiteBuilder();
  const { data, error } = useQuery(NewsletterWebVersionDocument, {
    variables: { token },
  });

  return (
    <NewsletterIssueWrapper className={className}>
      <NewsletterPageHead />

      {data?.newsletterWebVersion ?
        <NewsletterIssueFrame html={data.newsletterWebVersion} />
      : data ?
        <NewsletterLinkBroken profilePath={profilePath} />
      : error && <Alert severity="error">{error.message}</Alert>}
    </NewsletterIssueWrapper>
  );
}

/** What `NewsletterIssue` shows, fetched on the server. */
export const prefetchNewsletterIssue = async (
  client: ApolloClient,
  token: string
) => {
  await client.query({
    query: NewsletterWebVersionDocument,
    variables: { token },
  });
};
