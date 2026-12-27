import { useMutation } from '@apollo/client/react';
import {
  EditorialHouseRulesDocument,
  EditorialHouseRulesSettingsDocument,
  UpdateEditorialHouseRulesDocument,
} from '@wepublish/editor/api';
import {
  FormDrawer,
  FormDrawerPanel,
  useQueryLoader,
  useSingletonForm,
} from '@wepublish/form/editor';
import { CanUpdateEditorialAgent } from '@wepublish/permissions';
import { useState } from 'react';
import { useMatch, useNavigate } from 'react-router-dom';

import {
  fromHouseRules,
  toEditorialAgentVariables,
} from './editorial-agent.schema';
import {
  editorialAgentRuleRoutes,
  houseRulesView,
} from './editorial-agent.view';
import { useProviderOptions } from './editorial-agent-settings-drawer';
import { DefaultPromptContext } from './restore-default-prompt';

const writePermissions = [CanUpdateEditorialAgent.id];

export function HouseRulesSettingsForm() {
  const [defaultPrompt, setDefaultPrompt] = useState<string | null>(null);
  const providerProps = useProviderOptions();
  const load = useQueryLoader(EditorialHouseRulesSettingsDocument, {}, data => {
    setDefaultPrompt(data.editorialHouseRules.defaultPrompt);

    return fromHouseRules(data);
  });
  const [updateHouseRules] = useMutation(UpdateEditorialHouseRulesDocument, {
    refetchQueries: [EditorialHouseRulesDocument],
  });
  const houseRules = useSingletonForm(houseRulesView, {
    title: 'editorialAgent.houseRules.settingsTitle',
    collab: false,
    writePermissions,
    fields: { provider: { props: providerProps } },
    load,
    save: values =>
      updateHouseRules({ variables: toEditorialAgentVariables(values) }),
  });

  return (
    <DefaultPromptContext.Provider value={defaultPrompt}>
      <FormDrawerPanel controller={houseRules} />
    </DefaultPromptContext.Provider>
  );
}

export function HouseRulesSettingsDrawer() {
  const navigate = useNavigate();
  const open = useMatch(editorialAgentRuleRoutes.settings) !== null;

  return (
    <FormDrawer
      open={open}
      onClose={() => navigate(editorialAgentRuleRoutes.list)}
      width="md"
    >
      <HouseRulesSettingsForm />
    </FormDrawer>
  );
}
