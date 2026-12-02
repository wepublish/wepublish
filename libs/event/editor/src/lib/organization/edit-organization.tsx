import { useMutation, useQuery } from '@apollo/client/react';
import { Button } from '@mui/material';
import {
  DeleteOrganizationDocument,
  EditorOrganizationDocument,
  UpdateOrganizationDocument,
} from '@wepublish/editor/api';
import { FormPage, useEditForm, useQueryLoader } from '@wepublish/form/editor';
import { humanizeError } from '@wepublish/ui/editor';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';

import { ConfirmDialog } from '../confirm-dialog';
import { ORGANIZATIONS_PATH } from './organization-paths';
import {
  fromOrganization,
  organizationTitleParams,
  toOrganizationVariables,
} from './organization.schema';
import { organizationView } from './organization.view';
import { useOrganizationFields } from './use-organization-fields';

function DeleteOrganization({ id, name }: { id: string; name: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [deleteOrganization, { loading }] = useMutation(
    DeleteOrganizationDocument
  );

  const remove = async () => {
    try {
      await deleteOrganization({ variables: { id } });
      navigate(ORGANIZATIONS_PATH);
    } catch (refusal) {
      setError(humanizeError(refusal as Error));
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
        {t('agenda.organizations.form.delete')}
      </Button>

      <ConfirmDialog
        open={open}
        title={t('agenda.organizations.list.deleteTitle')}
        body={t('agenda.organizations.list.deleteBody', { name })}
        confirmLabel={t('agenda.organizations.list.confirmDelete')}
        busy={loading}
        error={error}
        onConfirm={remove}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

export function EditOrganizationForm({ id }: { id: string }) {
  const { data } = useQuery(EditorOrganizationDocument, { variables: { id } });
  const current = data?.organization ?? undefined;
  const load = useQueryLoader(
    EditorOrganizationDocument,
    { id },
    ({ organization }) => {
      if (!organization) {
        throw new Error('');
      }

      return fromOrganization(organization);
    }
  );
  const [updateOrganization] = useMutation(UpdateOrganizationDocument);
  const fields = useOrganizationFields({
    sensitive: current?.__typename === 'SensitiveDataOrganization',
    mayChangePrivileged: current?.viewerCan.updatePrivileged === true,
  });
  const readOnly = current?.viewerCan.update === false;
  const organization = useEditForm(organizationView, {
    title: 'agenda.organizations.form.editTitle',
    titleParams: organizationTitleParams,
    subtitle: readOnly ? 'agenda.organizations.form.readOnly' : undefined,
    readOnly,
    fields,
    headerActions:
      current?.viewerCan.delete ?
        <DeleteOrganization
          id={id}
          name={current.name}
        />
      : null,
    load,
    save: values =>
      updateOrganization({
        variables: { id, ...toOrganizationVariables(values) },
      }),
  });

  return <FormPage controller={organization} />;
}

export function EditOrganization() {
  const { id = '' } = useParams();

  return (
    <EditOrganizationForm
      key={id}
      id={id}
    />
  );
}
