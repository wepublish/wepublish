import { useMutation } from '@apollo/client/react';
import {
  AiProviderType,
  CreateAiSettingDocument,
  DeleteAiSettingDocument,
  SettingsIntegrationsAiDocument,
  UpdateSettingsIntegrationsAiDocument,
} from '@wepublish/editor/api';
import {
  FormDrawerPanel,
  useEditForm,
  useQueryLoader,
} from '@wepublish/form/editor';
import { CanUpdateAISettings } from '@wepublish/permissions';
import { useTranslation } from 'react-i18next';

import { AiSettingContext } from './aiConnectionFields';
import {
  type AiSetting,
  aiProviderDefaults,
  aiProviderNames,
  chatProviderTypes,
  fromAiSetting,
  isV0,
  toAiSettingVariables,
} from './aiIntegration.schema';
import { aiSettingView } from './aiIntegration.view';
import vercelLogo from './assets/vercel.svg';
import { findSetting, settingName } from './integrationPaths';
import { IntegrationSettings } from './integrationSettings';
import { secretPlaceholder } from './secretPlaceholder';

const writePermissions = [CanUpdateAISettings.id];

const chatProviderOptions = chatProviderTypes.map(value => ({
  label: aiProviderNames[value],
  value,
  ...aiProviderDefaults[value],
}));

const aiLogo = (setting: AiSetting) => (isV0(setting) ? vercelLogo : undefined);

const aiTypeLabel = (setting: AiSetting) => aiProviderNames[setting.type];

const canDeleteAiSetting = (setting: AiSetting) => !isV0(setting);

export function AISettingForm({ setting }: { setting: AiSetting }) {
  const load = useQueryLoader(SettingsIntegrationsAiDocument, {}, data =>
    fromAiSetting(findSetting(data.aiSettings, setting.id))
  );
  const [updateSetting] = useMutation(UpdateSettingsIntegrationsAiDocument);
  const controller = useEditForm(aiSettingView, {
    title: 'integrations.editSetting',
    collab: { resource: 'aiSetting', id: setting.id },
    titleParams: () => ({ name: settingName(setting) }),
    writePermissions,
    fields: { apiKey: { placeholder: secretPlaceholder(setting.isApiKeySet) } },
    load,
    save: values =>
      updateSetting({ variables: toAiSettingVariables(setting.id, values) }),
  });

  return (
    <AiSettingContext.Provider value={setting}>
      <FormDrawerPanel controller={controller} />
    </AiSettingContext.Provider>
  );
}

export function AIIntegrationForm() {
  const { t } = useTranslation();

  return (
    <IntegrationSettings<AiSetting>
      type="ai"
      query={SettingsIntegrationsAiDocument}
      dataKey="aiSettings"
      registry={{
        createMutation: CreateAiSettingDocument,
        deleteMutation: DeleteAiSettingDocument,
        types: chatProviderOptions,
      }}
      fixedProvider={{
        id: 'v0',
        type: AiProviderType.V0,
        name: 'V0',
        createMutation: CreateAiSettingDocument,
        createLabel: t('integrations.aiSettings.addV0'),
      }}
      canDelete={canDeleteAiSetting}
      getLogo={aiLogo}
      getTypeLabel={aiTypeLabel}
    >
      {setting => <AISettingForm setting={setting} />}
    </IntegrationSettings>
  );
}
