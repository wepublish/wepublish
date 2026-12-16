import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import {
  CreateNewsletterSenderDocument,
  NewsletterSenderDocument,
  UpdateNewsletterSenderDocument,
} from '@wepublish/editor/api';
import {
  FormPage,
  useQueryLoader,
  useSingletonForm,
} from '@wepublish/form/editor';
import {
  CanCreateMailProviderSettings,
  CanGetMailProviderSettings,
  CanUpdateMailProviderSettings,
} from '@wepublish/permissions';
import { createCheckedPermissionComponent } from '@wepublish/ui/editor';

import {
  fromNewsletterSender,
  toNewsletterSenderInput,
} from './newsletterSender.schema';
import { newsletterSenderView } from './newsletterSender.view';
import { secretPlaceholder } from './secretPlaceholder';

// The first save creates the sender, every later one changes it; the API
// checks which of the two the user may do.
const writePermissions = [
  CanCreateMailProviderSettings.id,
  CanUpdateMailProviderSettings.id,
];

/**
 * The newsletter sender: the relay's SMTP access, the sender of the mails,
 * the footer's organisation details, and the relay webhook. One per medium,
 * so a singleton page; `collab: false`, as there is no room for it.
 */
function NewsletterSenderForm() {
  const client = useApolloClient();
  const { data } = useQuery(NewsletterSenderDocument);
  const stored = data?.newsletterSender;
  const load = useQueryLoader(NewsletterSenderDocument, {}, result =>
    fromNewsletterSender(result.newsletterSender)
  );
  const [createSender] = useMutation(CreateNewsletterSenderDocument, {
    refetchQueries: [NewsletterSenderDocument],
  });
  const [updateSender] = useMutation(UpdateNewsletterSenderDocument, {
    refetchQueries: [NewsletterSenderDocument],
  });

  const sender = useSingletonForm(newsletterSenderView, {
    title: 'integrations.newsletterSender.title',
    closePath: '/integrations',
    collab: false,
    writePermissions,
    fields: {
      smtpPassword: {
        placeholder: secretPlaceholder(stored?.isSmtpPasswordSet),
      },
      webhookSecret: {
        placeholder: secretPlaceholder(stored?.isWebhookSecretSet),
      },
    },
    load,
    save: async values => {
      const input = toNewsletterSenderInput(values);
      // Asked afresh: whether one exists decides between create and update.
      const { data: current } = await client.query({
        query: NewsletterSenderDocument,
        fetchPolicy: 'network-only',
      });
      const id = current?.newsletterSender?.id;

      return id ?
          updateSender({ variables: { id, input } })
        : createSender({ variables: { input } });
    },
  });

  return <FormPage controller={sender} />;
}

export const NewsletterSenderPage = createCheckedPermissionComponent([
  CanGetMailProviderSettings.id,
])(NewsletterSenderForm);
