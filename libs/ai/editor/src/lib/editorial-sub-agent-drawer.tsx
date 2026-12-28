import { useMutation } from '@apollo/client/react';
import {
  CreateEditorialSubAgentDocument,
  EditorialAgentDocument,
  UpdateEditorialSubAgentDocument,
} from '@wepublish/editor/api';
import {
  FormDrawer,
  FormDrawerPanel,
  useCreateForm,
  useEditForm,
  useQueryLoader,
  useRouteDrawer,
} from '@wepublish/form/editor';
import { CanUpdateEditorialAgent } from '@wepublish/permissions';
import { useState } from 'react';

import {
  fromEditorialSubAgent,
  subAgentOf,
  toEditorialSubAgentVariables,
} from './editorial-agent.schema';
import {
  editorialAgentRoutes,
  editorialSubAgentView,
} from './editorial-agent.view';
import { DefaultPromptContext } from './restore-default-prompt';

const writePermissions = [CanUpdateEditorialAgent.id];

export function EditorialSubAgentCreateForm() {
  const [createSubAgent] = useMutation(CreateEditorialSubAgentDocument, {
    refetchQueries: [EditorialAgentDocument],
    awaitRefetchQueries: true,
  });
  const subAgent = useCreateForm(editorialSubAgentView, {
    title: 'editorialAgent.subAgent.titleCreate',
    writePermissions,
    save: async values => {
      const { data } = await createSubAgent({
        variables: toEditorialSubAgentVariables(values),
      });

      return data?.createEditorialSubAgent.id;
    },
  });

  return <FormDrawerPanel controller={subAgent} />;
}

type EditorialSubAgentEditFormProps = {
  subAgentId: string;
};

export function EditorialSubAgentEditForm({
  subAgentId,
}: EditorialSubAgentEditFormProps) {
  const [defaultPrompt, setDefaultPrompt] = useState<string | null>(null);
  const load = useQueryLoader(EditorialAgentDocument, {}, data => {
    const stored = subAgentOf(data, subAgentId);
    setDefaultPrompt(stored.defaultPrompt ?? null);

    return fromEditorialSubAgent(stored);
  });
  const [updateSubAgent] = useMutation(UpdateEditorialSubAgentDocument);
  const subAgent = useEditForm(editorialSubAgentView, {
    title: 'editorialAgent.subAgent.titleEdit',
    collab: { resource: 'editorialSubAgent', id: subAgentId },
    writePermissions,
    load,
    save: values =>
      updateSubAgent({
        variables: { id: subAgentId, ...toEditorialSubAgentVariables(values) },
      }),
  });

  return (
    <DefaultPromptContext.Provider value={defaultPrompt}>
      <FormDrawerPanel controller={subAgent} />
    </DefaultPromptContext.Provider>
  );
}

export function EditorialSubAgentDrawer() {
  const drawer = useRouteDrawer(editorialAgentRoutes);

  return (
    <FormDrawer
      open={drawer.open}
      onClose={drawer.close}
      width="md"
    >
      {drawer.mode === 'edit' && drawer.id !== undefined ?
        <EditorialSubAgentEditForm
          key={drawer.id}
          subAgentId={drawer.id}
        />
      : <EditorialSubAgentCreateForm />}
    </FormDrawer>
  );
}
