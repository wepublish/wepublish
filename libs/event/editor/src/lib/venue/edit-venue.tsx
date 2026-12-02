import { useMutation, useQuery } from '@apollo/client/react';
import { Button } from '@mui/material';
import {
  DeletePlaceDocument,
  EditorPlaceDocument,
  UpdatePlaceDocument,
} from '@wepublish/editor/api';
import { FormPage, useEditForm, useQueryLoader } from '@wepublish/form/editor';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';

import { ConfirmDialog } from '../confirm-dialog';
import { useVenueFields } from './use-venue-fields';
import { venueDeleteRefusal } from './venue-delete-refusal';
import { VENUES_PATH } from './venue-paths';
import { fromPlace, toPlaceVariables, venueTitleParams } from './venue.schema';
import { venueView } from './venue.view';

function DeleteVenue({ id, name }: { id: string; name: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [deletePlace, { loading }] = useMutation(DeletePlaceDocument);

  const remove = async () => {
    try {
      await deletePlace({ variables: { id } });
      navigate(VENUES_PATH);
    } catch (refusal) {
      setError(venueDeleteRefusal(t, refusal));
    }
  };

  return (
    <>
      <Button
        variant="text"
        color="error"
        onClick={() => {
          setError(undefined);
          setOpen(true);
        }}
      >
        {t('agenda.venues.delete.action')}
      </Button>

      <ConfirmDialog
        open={open}
        title={t('agenda.venues.delete.title')}
        body={t('agenda.venues.delete.body', { name })}
        confirmLabel={t('agenda.venues.delete.confirm')}
        busy={loading}
        error={error}
        onConfirm={remove}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

export function EditVenueForm({ id }: { id: string }) {
  const { data } = useQuery(EditorPlaceDocument, { variables: { id } });
  const current = data?.place ?? undefined;
  const load = useQueryLoader(EditorPlaceDocument, { id }, ({ place }) => {
    if (!place) {
      throw new Error('');
    }

    return fromPlace(place);
  });
  const [updatePlace] = useMutation(UpdatePlaceDocument);
  const { fields, missingOrganization } = useVenueFields(
    current?.viewerCan.updatePrivileged === true
  );
  const readOnly = current?.viewerCan.update === false;
  const venue = useEditForm(venueView, {
    title: 'agenda.venues.form.editTitle',
    titleParams: venueTitleParams,
    subtitle: readOnly ? 'agenda.venues.form.readOnly' : undefined,
    readOnly,
    fields,
    headerActions:
      current?.viewerCan.delete ?
        <DeleteVenue
          id={id}
          name={current.name}
        />
      : null,
    load,
    save: async (values, context) => {
      if (missingOrganization(values, context)) {
        return;
      }

      await updatePlace({ variables: { id, ...toPlaceVariables(values) } });
    },
  });

  return <FormPage controller={venue} />;
}

export function EditVenue() {
  const { id = '' } = useParams();

  return (
    <EditVenueForm
      key={id}
      id={id}
    />
  );
}
