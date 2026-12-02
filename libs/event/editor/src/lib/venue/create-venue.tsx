import { useMutation, useQuery } from '@apollo/client/react';
import {
  CreatePlaceDocument,
  TinyOrganizationListDocument,
} from '@wepublish/editor/api';
import { FormPage, useCreateForm } from '@wepublish/form/editor';
import type { OrganizationOption } from '@wepublish/ui/editor';
import { useSearchParams } from 'react-router-dom';

import { useVenueFields } from './use-venue-fields';
import { toPlaceVariables } from './venue.schema';
import { venueView } from './venue.view';

export function CreateVenueForm({
  organization,
}: {
  organization: OrganizationOption | null;
}) {
  const [createPlace] = useMutation(CreatePlaceDocument);
  const { fields, missingOrganization } = useVenueFields();
  const venue = useCreateForm(venueView, {
    title: 'agenda.venues.form.createTitle',
    defaultValues: { organization },
    fields,
    save: async (values, context) => {
      if (missingOrganization(values, context)) {
        return undefined;
      }

      const { data } = await createPlace({
        variables: toPlaceVariables(values),
      });

      return data?.createPlace.id;
    },
  });

  return <FormPage controller={venue} />;
}

export function CreateVenue() {
  const [searchParams] = useSearchParams();
  const organizationId = searchParams.get('organizationId');
  const { data, loading } = useQuery(TinyOrganizationListDocument, {
    variables: { filter: { ids: [organizationId ?? ''] }, take: 1 },
    skip: !organizationId,
  });

  if (loading) {
    return null;
  }

  const [organization] = data?.organizations.nodes ?? [];

  return (
    <CreateVenueForm
      key={organizationId}
      organization={
        organization ? { id: organization.id, name: organization.name } : null
      }
    />
  );
}
