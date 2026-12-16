import { useMutation } from '@apollo/client/react';
import {
  CreateNewsletterMergeFieldDefinitionDocument,
  NewsletterMergeFieldDefinitionsDocument,
  UpdateNewsletterMergeFieldDefinitionDocument,
} from '@wepublish/editor/api';
import {
  FormDrawer,
  FormDrawerPanel,
  useCreateForm,
  useEditForm,
  useQueryLoader,
  useRouteDrawer,
} from '@wepublish/form/editor';
import { CanUpdateMailchimpSyncSettings } from '@wepublish/permissions';

import { fromMergeField, toMergeFieldInput } from './mergeField.schema';
import { mergeFieldRoutes, mergeFieldView } from './mergeField.view';

const writePermissions = [CanUpdateMailchimpSyncSettings.id];

export function MergeFieldCreateForm() {
  const [createMergeField] = useMutation(
    CreateNewsletterMergeFieldDefinitionDocument,
    { refetchQueries: [NewsletterMergeFieldDefinitionsDocument] }
  );
  const mergeField = useCreateForm(mergeFieldView, {
    title: 'mergeFields.createTitle',
    writePermissions,
    save: async values => {
      const { data } = await createMergeField({
        variables: { input: toMergeFieldInput(values) },
      });

      return data?.createNewsletterMergeFieldDefinition.id;
    },
  });

  return <FormDrawerPanel controller={mergeField} />;
}

type MergeFieldEditFormProps = {
  mergeFieldId: string;
};

export function MergeFieldEditForm({ mergeFieldId }: MergeFieldEditFormProps) {
  const load = useQueryLoader(
    NewsletterMergeFieldDefinitionsDocument,
    {},
    data => {
      const definition = data.newsletterMergeFieldDefinitions.find(
        ({ id }) => id === mergeFieldId
      );

      if (definition === undefined) {
        throw new Error('Merge-Feld nicht gefunden');
      }

      return fromMergeField(definition);
    }
  );
  const [updateMergeField] = useMutation(
    UpdateNewsletterMergeFieldDefinitionDocument,
    { refetchQueries: [NewsletterMergeFieldDefinitionsDocument] }
  );
  const mergeField = useEditForm(mergeFieldView, {
    title: 'mergeFields.editTitle',
    collab: false,
    writePermissions,
    load,
    save: values =>
      updateMergeField({
        variables: { id: mergeFieldId, input: toMergeFieldInput(values) },
      }),
  });

  return <FormDrawerPanel controller={mergeField} />;
}

export function MergeFieldDrawer() {
  const drawer = useRouteDrawer(mergeFieldRoutes);

  return (
    <FormDrawer
      open={drawer.open}
      onClose={drawer.close}
      width="md"
    >
      {drawer.mode === 'edit' && drawer.id !== undefined ?
        <MergeFieldEditForm
          key={drawer.id}
          mergeFieldId={drawer.id}
        />
      : <MergeFieldCreateForm />}
    </FormDrawer>
  );
}
