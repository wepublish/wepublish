import { ApolloClient } from '@apollo/client';
import { useMutation, useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { useUser } from '@wepublish/authentication/website';
import { ContentWrapper } from '@wepublish/content/website';
import { NewsletterListContainer } from '@wepublish/membership/website';
import {
  ConfirmNewsletterSubscriptionDocument,
  FeaturesDocument,
  MyNewsletterListsDocument,
} from '@wepublish/website/api';
import { useWebsiteBuilder } from '@wepublish/website/builder';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { useWebsiteFeature } from '../../use-website-feature';

export const ProfileNewsletterWrapper = styled(ContentWrapper)`
  gap: ${({ theme }) => theme.spacing(2)};
`;

export type ProfileNewsletterProps = {
  className?: string;
  /** The `?confirmNewsletter=` token of a double opt-in mail. */
  confirmToken?: string;
  /** Called once the token was used, to take it out of the address. */
  onConfirmTokenUsed?: () => void;
};

/**
 * The newsletter section of the profile. Framework-neutral: the Next and the
 * TanStack profile read the token from their own router and clean the
 * address up in `onConfirmTokenUsed`.
 */
export function ProfileNewsletter({
  className,
  confirmToken,
  onConfirmTokenUsed,
}: ProfileNewsletterProps) {
  const {
    elements: { H4, Alert, Paragraph },
  } = useWebsiteBuilder();
  const { t } = useTranslation();
  const { user } = useUser();
  const enabled = useWebsiteFeature('newsletter-lists');
  const { data } = useQuery(MyNewsletterListsDocument, { skip: !enabled });
  const [confirm, { data: confirmData, error: confirmError }] = useMutation(
    ConfirmNewsletterSubscriptionDocument
  );
  const confirmed = useRef<string>(undefined);

  useEffect(() => {
    if (!enabled || !confirmToken || confirmed.current === confirmToken) {
      return;
    }

    confirmed.current = confirmToken;

    const done = () => onConfirmTokenUsed?.();
    confirm({ variables: { token: confirmToken } }).then(done, done);
  }, [enabled, confirmToken, confirm, onConfirmTokenUsed]);

  const lists = data?.myNewsletterLists ?? [];

  if (!enabled || (!lists.length && !confirmData && !confirmError)) {
    return null;
  }

  return (
    <ProfileNewsletterWrapper className={className}>
      {confirmData && (
        <Alert severity="success">{t('newsletter.confirmed')}</Alert>
      )}

      {confirmError && <Alert severity="error">{confirmError.message}</Alert>}

      {!!lists.length && (
        <>
          <H4 component={'h1'}>{t('newsletter.title')}</H4>
          <Paragraph>
            {t('newsletter.intro')}
            {user?.email &&
              ` ${t('newsletter.recipient', { email: user.email })}`}
          </Paragraph>
          <NewsletterListContainer />
        </>
      )}
    </ProfileNewsletterWrapper>
  );
}

/**
 * Server-side prefetch of what `ProfileNewsletter` renders. The api refuses
 * the lists while the feature is off, so they wait for the feature flags.
 */
export const prefetchProfileNewsletter = async (client: ApolloClient) => {
  const { data } = await client.query({ query: FeaturesDocument });

  if (data?.features?.includes('newsletter-lists')) {
    await client.query({ query: MyNewsletterListsDocument });
  }
};
