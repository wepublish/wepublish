import type {
  SettingAnalyticsCredentialsInput,
  SettingsIntegrationsAnalyticsQuery,
} from '@wepublish/editor/api';
import { type FormDefaultValues, formFields } from '@wepublish/form/editor';
import { z } from 'zod/v4';

export const analyticsCredentialsSchema = z.object({
  type: z.string(),
  project_id: z.string(),
  private_key_id: z.string().meta({ secret: true }),
  private_key: z.string().meta({ secret: true }),
  client_email: z.string(),
  client_id: z.string(),
});

export const analyticsSettingSchema = z.object({
  hotAndTrending: z.boolean().nullish().meta({
    label: 'integrations.analyticsSettings.hotAndTrending',
    description: 'integrations.analyticsSettings.hotAndTrendingInfo',
  }),
  articlePrefix: z.string().nullish().meta({
    label: 'integrations.analyticsSettings.articlePrefix',
    description: 'integrations.analyticsSettings.articlePrefixInfo',
  }),
  property: z.string().nullish().meta({
    label: 'integrations.analyticsSettings.property',
    description: 'integrations.analyticsSettings.propertyInfo',
  }),
  credentials: z
    .custom<SettingAnalyticsCredentialsInput>()
    .nullish()
    .transform(credentials => credentials ?? undefined)
    .meta({
      label: 'integrations.analyticsSettings.credentials',
      description: 'integrations.analyticsSettings.credentialsInfo',
      secret: true,
    }),
  apiKey: formFields.secret().meta({
    label: 'integrations.analyticsSettings.apiKey',
  }),
  url: z.url().or(z.literal('')).nullish().meta({
    label: 'integrations.analyticsSettings.url',
  }),
});

export type AnalyticsSetting =
  SettingsIntegrationsAnalyticsQuery['analyticsProviderSettings'][number];

export const fromAnalyticsSetting = ({
  hotAndTrending,
  articlePrefix,
  property,
  url,
}: AnalyticsSetting): FormDefaultValues<typeof analyticsSettingSchema> => ({
  hotAndTrending,
  articlePrefix,
  property,
  url,
});
