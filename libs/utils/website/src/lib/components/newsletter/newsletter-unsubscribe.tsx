import { ApolloClient } from '@apollo/client';
import { useMutation, useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { ContentWrapper } from '@wepublish/content/website';
import {
  NewsletterUnsubscribeInfoDocument,
  UnsubscribeNewsletterDocument,
} from '@wepublish/website/api';
import { useWebsiteBuilder } from '@wepublish/website/builder';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { NewsletterLinkBroken } from './newsletter-link-broken';
import { NewsletterPageHead } from './newsletter-page-head';

/** The token in the unsubscribe link of a test mail. */
export const NEWSLETTER_TEST_TOKEN = 'test';

export const NewsletterUnsubscribeWrapper = styled(ContentWrapper)`
  gap: ${({ theme }) => theme.spacing(2)};
`;

export type NewsletterUnsubscribeProps = {
  token: string;
  /** Where the reader manages their newsletters. */
  profilePath?: string;
  className?: string;
};

function UnsubscribeTestMail() {
  const {
    elements: { H4, Paragraph, Button, Alert },
  } = useWebsiteBuilder();
  const { t } = useTranslation();
  const [pressed, setPressed] = useState(false);

  return (
    <>
      <H4 component="h1">{t('newsletter.unsubscribe.title')}</H4>
      <Paragraph>{t('newsletter.unsubscribe.testNotice')}</Paragraph>

      {pressed ?
        <Alert severity="info">{t('newsletter.unsubscribe.testDone')}</Alert>
      : <div>
          <Button onClick={() => setPressed(true)}>
            {t('newsletter.unsubscribe.submit')}
          </Button>
        </div>
      }
    </>
  );
}

function UnsubscribeByToken({
  token,
  profilePath,
}: Required<Pick<NewsletterUnsubscribeProps, 'token' | 'profilePath'>>) {
  const {
    elements: { H4, Paragraph, Button, Alert, Link },
  } = useWebsiteBuilder();
  const { t } = useTranslation();
  const { data, error } = useQuery(NewsletterUnsubscribeInfoDocument, {
    variables: { token },
  });
  const [
    unsubscribe,
    { data: unsubscribed, loading: unsubscribing, error: unsubscribeError },
  ] = useMutation(UnsubscribeNewsletterDocument);

  if (unsubscribed) {
    const listName = unsubscribed.unsubscribeNewsletter?.listName;

    if (!listName) {
      return <NewsletterLinkBroken profilePath={profilePath} />;
    }

    return (
      <>
        <H4 component="h1">{t('newsletter.unsubscribe.doneTitle')}</H4>
        <Paragraph>{t('newsletter.unsubscribe.done', { listName })}</Paragraph>
        <Link href={profilePath}>{t('newsletter.unsubscribe.manage')}</Link>
      </>
    );
  }

  if (!data) {
    return error ? <Alert severity="error">{error.message}</Alert> : null;
  }

  const listName = data.newsletterUnsubscribeInfo?.listName;

  if (!listName) {
    return <NewsletterLinkBroken profilePath={profilePath} />;
  }

  return (
    <>
      <H4 component="h1">{t('newsletter.unsubscribe.title')}</H4>
      <Paragraph>
        {t('newsletter.unsubscribe.question', { listName })}
      </Paragraph>

      {unsubscribeError && (
        <Alert severity="error">{unsubscribeError.message}</Alert>
      )}

      <div>
        <Button
          disabled={unsubscribing}
          onClick={() =>
            // The error is shown from the hook's state.
            unsubscribe({ variables: { token } }).catch(() => undefined)
          }
        >
          {t('newsletter.unsubscribe.submit')}
        </Button>
      </div>
    </>
  );
}

/**
 * `/newsletter/unsubscribe/:token`, the unsubscribe link of a newsletter
 * mail. Opening it changes nothing — mail scanners open every link — only
 * the button unsubscribes. The token `test` comes from test mails and never
 * reaches the api.
 */
export function NewsletterUnsubscribe({
  token,
  profilePath = '/profile',
  className,
}: NewsletterUnsubscribeProps) {
  return (
    <NewsletterUnsubscribeWrapper className={className}>
      <NewsletterPageHead />

      {token === NEWSLETTER_TEST_TOKEN ?
        <UnsubscribeTestMail />
      : <UnsubscribeByToken
          token={token}
          profilePath={profilePath}
        />
      }
    </NewsletterUnsubscribeWrapper>
  );
}

/** What `NewsletterUnsubscribe` shows, fetched on the server. Reads only. */
export const prefetchNewsletterUnsubscribe = async (
  client: ApolloClient,
  token: string
) => {
  if (token === NEWSLETTER_TEST_TOKEN) {
    return;
  }

  await client.query({
    query: NewsletterUnsubscribeInfoDocument,
    variables: { token },
  });
};
