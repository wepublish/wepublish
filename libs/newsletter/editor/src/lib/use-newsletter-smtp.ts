import { useQuery } from '@apollo/client/react';
import { NewsletterSmtpAvailableDocument } from '@wepublish/editor/api';
import { useFeature } from '@wepublish/ui/editor';

/**
 * Whether the editor offers the SMTP channel: the medium has the feature, and
 * the API has a queue and a sender. False until both are known, like
 * `useFeature`, so nothing SMTP flashes in. The API refuses the question while
 * the feature is off, so it is only asked once the feature is on.
 */
export function useNewsletterSmtp() {
  const feature = useFeature('newsletter-smtp');
  const { data } = useQuery(NewsletterSmtpAvailableDocument, {
    skip: !feature,
  });

  return feature && !!data?.newsletterSmtpAvailable;
}
