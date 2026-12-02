import { useMutation } from '@apollo/client/react';
import { CreateOrganizationDocument } from '@wepublish/editor/api';
import { FormPage, useCreateForm } from '@wepublish/form/editor';
import { CanUpdateOtherOrganizations } from '@wepublish/permissions';
import { useAuthorisation } from '@wepublish/ui/editor';

import { toOrganizationVariables } from './organization.schema';
import { organizationView } from './organization.view';
import { useOrganizationFields } from './use-organization-fields';

export function CreateOrganization() {
  const mayUpdateAny =
    useAuthorisation(CanUpdateOtherOrganizations.id) === true;
  const [createOrganization] = useMutation(CreateOrganizationDocument);
  const fields = useOrganizationFields({
    sensitive: true,
    mayChangePrivileged: mayUpdateAny,
  });
  const organization = useCreateForm(organizationView, {
    title: 'agenda.organizations.form.createTitle',
    fields,
    save: async values => {
      const { data } = await createOrganization({
        variables: toOrganizationVariables(values),
      });

      return data?.createOrganization.id;
    },
  });

  return <FormPage controller={organization} />;
}
