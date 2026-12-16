import { useMutation } from '@apollo/client/react';
import { CreateNewsletterListDocument } from '@wepublish/editor/api';
import { FormPage, useCreateForm } from '@wepublish/form/editor';
import { PermissionControl } from '@wepublish/ui/editor';

import { createListPermissions } from './newsletter-permissions';
import { toNewsletterListVariables } from './newsletter-list.schema';
import { newsletterListView } from './newsletter-list.view';

export const NewsletterListCreateForm = () => {
  const [createNewsletterList] = useMutation(CreateNewsletterListDocument);
  const list = useCreateForm(newsletterListView, {
    title: 'newsletter.form.createTitle',
    save: async values => {
      const { data } = await createNewsletterList({
        variables: toNewsletterListVariables(values),
      });

      return data?.createNewsletterList.id;
    },
  });

  return <FormPage controller={list} />;
};

export const NewsletterListCreateView = () => (
  <PermissionControl
    qualifyingPermissions={createListPermissions}
    showRejectionMessage
  >
    <NewsletterListCreateForm />
  </PermissionControl>
);
