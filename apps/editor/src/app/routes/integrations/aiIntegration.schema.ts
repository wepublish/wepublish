import {
  type SettingsIntegrationsAiQuery,
  type UpdateSettingsIntegrationsAiMutationVariables,
  AiProviderType,
} from '@wepublish/editor/api';
import {
  type FormDefaultValues,
  type FormOutput,
  crossField,
  formFields,
} from '@wepublish/form/editor';
import { z } from 'zod/v4';

export const aiProviderNames: Record<AiProviderType, string> = {
  [AiProviderType.Anthropic]: 'Claude (Anthropic)',
  [AiProviderType.Openai]: 'OpenAI',
  [AiProviderType.Gemini]: 'Google Gemini',
  [AiProviderType.WeAssist]: 'We.Assist (We.Publish)',
  [AiProviderType.V0]: 'v0 (Vercel)',
};

export const aiProviderDefaults: Partial<
  Record<AiProviderType, { id: string; name: string }>
> = {
  [AiProviderType.Anthropic]: { id: 'claude', name: 'Claude' },
  [AiProviderType.Openai]: { id: 'openai', name: 'OpenAI' },
  [AiProviderType.Gemini]: { id: 'gemini', name: 'Google Gemini' },
  [AiProviderType.WeAssist]: { id: 'we-assist', name: 'We.Assist' },
};

export const chatProviderTypes = [
  AiProviderType.Anthropic,
  AiProviderType.Openai,
  AiProviderType.Gemini,
  AiProviderType.WeAssist,
];

const aiSettingFields = z.object({
  type: z.enum(AiProviderType).meta({
    label: 'integrations.aiSettings.type',
  }),
  name: z.string().nullish().meta({ label: 'name' }),
  apiKey: formFields.secret().meta({
    label: 'integrations.aiSettings.apiKey',
    description: 'integrations.aiSettings.apiKeyInfo',
  }),
  model: z.string().nullish().meta({
    label: 'integrations.aiSettings.model',
    description: 'integrations.aiSettings.modelInfo',
  }),
  url: z.url().or(z.literal('')).nullish().meta({
    label: 'integrations.aiSettings.url',
    description: 'integrations.aiSettings.urlInfo',
  }),
  systemPrompt: formFields.textarea().nullish().meta({
    label: 'integrations.aiSettings.systemPrompt',
    description: 'integrations.aiSettings.systemPromptInfo',
  }),
});

type AiSettingType = { type?: AiProviderType | null };

export const isV0 = ({ type }: AiSettingType) => type === AiProviderType.V0;

export const needsModel = ({ type }: AiSettingType) =>
  type !== AiProviderType.V0 && type !== AiProviderType.Anthropic;

export const takesUrl = ({ type }: AiSettingType) =>
  type === AiProviderType.WeAssist || type === AiProviderType.Openai;

const required = { error: 'form.errors.required' } as const;

export const aiSettingSchema = crossField(
  aiSettingFields,
  ['type', 'model'],
  values => !needsModel(values) || !!values.model?.trim(),
  { path: ['model'], ...required }
);

export type AiSetting = SettingsIntegrationsAiQuery['aiSettings'][number];

export const fromAiSetting = ({
  type,
  name,
  model,
  url,
  systemPrompt,
}: AiSetting): FormDefaultValues<typeof aiSettingSchema> => ({
  type,
  name,
  model,
  url,
  systemPrompt,
});

export const toAiSettingVariables = (
  id: string,
  {
    type,
    name,
    apiKey,
    model,
    url,
    systemPrompt,
  }: FormOutput<typeof aiSettingSchema>
): UpdateSettingsIntegrationsAiMutationVariables =>
  isV0({ type }) ?
    { id, apiKey, systemPrompt }
  : {
      id,
      name,
      apiKey,
      model: model?.trim() || null,
      // The form does not show the others their url, so it stays as it is.
      url: takesUrl({ type }) ? url || null : undefined,
    };
