import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import {
  NewsletterCampaignPreviewDocument,
  PreviewNewsletterCampaignDocument,
} from '@wepublish/editor/api';
import type { UserSearchValue } from '@wepublish/ui/editor';
import {
  createCheckedPermissionComponent,
  humanizeError,
  useHasPermission,
  UserSearch,
} from '@wepublish/ui/editor';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';

export const PreviewPage = styled.div`
  display: flex;
  flex-direction: column;
  height: 100vh;
`;

export const PreviewBar = styled.div`
  flex: 0 0 auto;
  max-width: 480px;
  padding: ${({ theme }) => theme.spacing(2)};
`;

export const PreviewFrame = styled.iframe`
  display: block;
  flex: 1 1 auto;
  width: 100%;
  border: 0;
`;

// Module level: `useHasPermission` memoises on the array's identity, and it
// asks for any one of them, so the three are asked one by one.
const CAN_GET_USERS = ['CAN_GET_USERS'];
const CAN_GET_USER = ['CAN_GET_USER'];
const CAN_GET_NEWSLETTER_CAMPAIGNS = ['CAN_GET_NEWSLETTER_CAMPAIGNS'];

/**
 * The stored issue as Mailchimp would receive it, or, with a reader picked,
 * as that reader would receive it over SMTP.
 *
 * Sandboxed without `allow-scripts` and without `allow-same-origin`: the frame
 * gets an opaque origin, so whatever the HTML holds can neither run nor reach
 * the editor's session token. Popups stay allowed, so the mail's links open in
 * a new tab as they would in an inbox.
 *
 * The picker needs the people list to search (CanGetUsers) and the API asks
 * for CanGetUser and CanGetNewsletterCampaigns, so it is offered with all three.
 */
function NewsletterCampaignPreview() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const [reader, setReader] = useState<UserSearchValue | null>(null);
  const canPickReader = [
    useHasPermission(CAN_GET_USERS),
    useHasPermission(CAN_GET_USER),
    useHasPermission(CAN_GET_NEWSLETTER_CAMPAIGNS),
  ].every(Boolean);

  const { data, error } = useQuery(NewsletterCampaignPreviewDocument, {
    variables: { id },
  });
  const personal = useQuery(PreviewNewsletterCampaignDocument, {
    variables: { id, userId: reader?.id ?? '' },
    skip: !reader,
  });

  if (error) {
    return <p>{error.message}</p>;
  }

  if (!data) {
    return <p>{t('newsletter.editor.loading')}</p>;
  }

  const html =
    reader ?
      personal.data?.previewNewsletterCampaign
    : data.newsletterCampaignPreview;

  return (
    <PreviewPage>
      {canPickReader && (
        <PreviewBar>
          <UserSearch
            name="previewAs"
            label={t('newsletter.editor.previewAs')}
            user={reader as never}
            onUpdateUser={user => setReader(user ?? null)}
          />
          {reader && personal.error && (
            <p role="alert">{humanizeError(personal.error)}</p>
          )}
        </PreviewBar>
      )}

      {html === undefined ?
        <p>{t('newsletter.editor.loading')}</p>
      : <PreviewFrame
          title={t('newsletter.editor.preview')}
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          srcDoc={html}
        />
      }
    </PreviewPage>
  );
}

const CheckedPermissionComponent = createCheckedPermissionComponent([
  'CAN_GET_NEWSLETTER_CAMPAIGNS',
])(NewsletterCampaignPreview);
export { CheckedPermissionComponent as NewsletterCampaignPreview };
