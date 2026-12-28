import { useMutation, useQuery } from '@apollo/client/react';
import {
  type EditorialAgentProviderFragment,
  EditorialAgentDocument,
  EditorialAgentProvidersDocument,
  EditorialAgentSettingsDocument,
  UpdateEditorialAgentDocument,
} from '@wepublish/editor/api';
import {
  entityProps,
  FormDrawer,
  FormDrawerPanel,
  useQueryLoader,
  useSingletonForm,
} from '@wepublish/form/editor';
import { CanUpdateEditorialAgent } from '@wepublish/permissions';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMatch, useNavigate } from 'react-router-dom';

import {
  fromEditorialAgent,
  toEditorialAgentVariables,
} from './editorial-agent.schema';
import {
  editorialAgentRoutes,
  editorialAgentView,
} from './editorial-agent.view';
import { DefaultPromptContext } from './restore-default-prompt';

const writePermissions = [CanUpdateEditorialAgent.id];

const noProviders: EditorialAgentProviderFragment[] = [];

export function useProviderOptions() {
  const { t } = useTranslation();
  const { data, loading } = useQuery(EditorialAgentProvidersDocument);

  return entityProps({
    options: data?.editorialAgentProviders ?? noProviders,
    getOptionLabel: ({ name, model, configured }) => {
      const label = model ? `${name} (${model})` : name;

      return configured ? label : (
          t('editorialAgent.providerIncomplete', { name: label })
        );
    },
    loading,
  });
}

export function EditorialAgentSettingsForm() {
  const [defaultPrompt, setDefaultPrompt] = useState<string | null>(null);
  const providerProps = useProviderOptions();
  const load = useQueryLoader(EditorialAgentSettingsDocument, {}, data => {
    setDefaultPrompt(data.editorialAgent.defaultPrompt);

    return fromEditorialAgent(data);
  });
  const [updateAgent] = useMutation(UpdateEditorialAgentDocument, {
    refetchQueries: [EditorialAgentDocument],
  });
  const agent = useSingletonForm(editorialAgentView, {
    title: 'editorialAgent.settingsTitle',
    collab: { resource: 'editorialAgent' },
    writePermissions,
    fields: { provider: { props: providerProps } },
    load,
    save: values =>
      updateAgent({ variables: toEditorialAgentVariables(values) }),
  });

  return (
    <DefaultPromptContext.Provider value={defaultPrompt}>
      <FormDrawerPanel controller={agent} />
    </DefaultPromptContext.Provider>
  );
}

export function EditorialAgentSettingsDrawer() {
  const navigate = useNavigate();
  const open = useMatch(editorialAgentRoutes.settings) !== null;

  return (
    <FormDrawer
      open={open}
      onClose={() => navigate(editorialAgentRoutes.list)}
      width="md"
    >
      <EditorialAgentSettingsForm />
    </FormDrawer>
  );
}
