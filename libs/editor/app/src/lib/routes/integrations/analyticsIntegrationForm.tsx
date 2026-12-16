import { useMutation } from '@apollo/client/react';
import {
  AnalyticsProviderType,
  CreateAnalyticsProviderSettingDocument,
  SettingsIntegrationsAnalyticsDocument,
  UpdateAnalyticsProviderSettingDocument,
} from '@wepublish/editor/api';
import {
  bindComponent,
  FormDrawerPanel,
  useEditForm,
  useQueryLoader,
} from '@wepublish/form/editor';
import { CanUpdateAnalyticsProviderSettings } from '@wepublish/permissions';

import {
  type AnalyticsSetting,
  fromAnalyticsSetting,
} from './analyticsIntegration.schema';
import { analyticsSettingView } from './analyticsIntegration.view';
import googleLogo from './assets/google.svg';
import plausibleLogo from './assets/plausible.svg';
import umamiLogo from './assets/umami.svg';
import { CredentialsDropzoneField } from './credentialsDropzone';
import { findSetting, settingName } from './integrationPaths';
import { IntegrationSettings } from './integrationSettings';
import { secretPlaceholder } from './secretPlaceholder';

const writePermissions = [CanUpdateAnalyticsProviderSettings.id];

const analyticsLogo = (setting: AnalyticsSetting) => {
  switch (setting.type) {
    case AnalyticsProviderType.Plausible:
      return plausibleLogo;
    case AnalyticsProviderType.Umami:
      return umamiLogo;
    default:
      return googleLogo;
  }
};

const providerFields = (setting: AnalyticsSetting) => {
  const credentialsComponent = bindComponent(CredentialsDropzoneField, {
    stored: setting.isCredentialsSet,
  });
  const apiKey = (description: string) => ({
    description,
    placeholder: secretPlaceholder(setting.isCredentialsSet),
    props: { autoComplete: 'one-time-code' },
  });

  switch (setting.type) {
    case AnalyticsProviderType.Plausible:
      return {
        property: {
          label: 'integrations.analyticsSettings.plausibleSiteId',
          description: 'integrations.analyticsSettings.plausibleSiteIdInfo',
          placeholder:
            'integrations.analyticsSettings.plausibleSiteIdPlaceholder',
        },
        apiKey: apiKey('integrations.analyticsSettings.plausibleApiKeyInfo'),
        url: {
          label: 'integrations.analyticsSettings.plausibleUrl',
          description: 'integrations.analyticsSettings.plausibleUrlInfo',
          placeholder: 'https://plausible.io',
        },
        credentials: { component: credentialsComponent, hidden: true },
      };
    case AnalyticsProviderType.Umami:
      return {
        property: {
          label: 'integrations.analyticsSettings.umamiWebsiteId',
          description: 'integrations.analyticsSettings.umamiWebsiteIdInfo',
          placeholder:
            'integrations.analyticsSettings.umamiWebsiteIdPlaceholder',
        },
        apiKey: apiKey('integrations.analyticsSettings.umamiApiKeyInfo'),
        url: {
          label: 'integrations.analyticsSettings.umamiUrl',
          description: 'integrations.analyticsSettings.umamiUrlInfo',
          placeholder: 'https://api.umami.is/v1',
        },
        credentials: { component: credentialsComponent, hidden: true },
      };
    default:
      return {
        apiKey: { hidden: true },
        url: { hidden: true },
        credentials: { component: credentialsComponent },
      };
  }
};

export function AnalyticsSettingForm({
  setting,
}: {
  setting: AnalyticsSetting;
}) {
  const load = useQueryLoader(SettingsIntegrationsAnalyticsDocument, {}, data =>
    fromAnalyticsSetting(
      findSetting(data.analyticsProviderSettings, setting.id)
    )
  );
  const [updateSetting] = useMutation(UpdateAnalyticsProviderSettingDocument);
  const controller = useEditForm(analyticsSettingView, {
    title: 'integrations.editSetting',
    collab: { resource: 'analyticsSetting', id: setting.id },
    titleParams: () => ({ name: settingName(setting) }),
    writePermissions,
    fields: providerFields(setting),
    load,
    save: values => updateSetting({ variables: { id: setting.id, ...values } }),
  });

  return <FormDrawerPanel controller={controller} />;
}

export function AnalyticsIntegrationForm() {
  return (
    <IntegrationSettings<AnalyticsSetting>
      type="analytics"
      query={SettingsIntegrationsAnalyticsDocument}
      dataKey="analyticsProviderSettings"
      fixedProvider={{
        id: 'google-analytics',
        type: AnalyticsProviderType.Google,
        name: 'Google Analytics',
        createMutation: CreateAnalyticsProviderSettingDocument,
      }}
      getLogo={analyticsLogo}
    >
      {setting => <AnalyticsSettingForm setting={setting} />}
    </IntegrationSettings>
  );
}
