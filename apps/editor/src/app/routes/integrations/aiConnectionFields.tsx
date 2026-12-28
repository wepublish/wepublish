import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { Alert, Button, CircularProgress, Link } from '@mui/material';
import {
  AiProviderType,
  AiSettingCheckDocument,
  AiSettingCheckStatus,
} from '@wepublish/editor/api';
import {
  type FormValues,
  type SectionComponentProps,
  bindComponent,
  editorForm,
  SuggestionField,
} from '@wepublish/form/editor';
import { humanizeError } from '@wepublish/ui/editor';
import { createContext, useContext, useState } from 'react';
import { useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { MdOpenInNew, MdSync } from 'react-icons/md';

import { type AiSetting, aiSettingSchema, isV0 } from './aiIntegration.schema';

type AiSettingValues = FormValues<typeof aiSettingSchema>;

type CheckedConnection = { apiKey?: string; url?: string };

export const AiSettingContext = createContext<AiSetting | null>(null);

const { Field } = editorForm.fieldsFor(aiSettingSchema);

const NO_MODELS: readonly string[] = [];

const keyPages: Partial<Record<AiProviderType, string>> = {
  [AiProviderType.Anthropic]: 'https://platform.claude.com/settings/keys',
  [AiProviderType.Openai]: 'https://platform.openai.com/api-keys',
  [AiProviderType.Gemini]: 'https://aistudio.google.com/apikey',
  [AiProviderType.WeAssist]: 'https://chat.wepublish.cloud',
};

const checkTexts: Record<AiSettingCheckStatus, string> = {
  [AiSettingCheckStatus.Ok]: 'integrations.aiSettings.check.ok',
  [AiSettingCheckStatus.MissingKey]: 'integrations.aiSettings.check.missingKey',
  [AiSettingCheckStatus.KeyNeeded]: 'integrations.aiSettings.check.keyNeeded',
  [AiSettingCheckStatus.InvalidKey]: 'integrations.aiSettings.check.invalidKey',
  [AiSettingCheckStatus.NoModels]: 'integrations.aiSettings.check.noModels',
  [AiSettingCheckStatus.Unreachable]:
    'integrations.aiSettings.check.unreachable',
  [AiSettingCheckStatus.Failed]: 'integrations.aiSettings.check.failed',
};

export const AiConnection = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing(3)};
`;

export const AiConnectionStatus = styled.div`
  display: grid;
  justify-items: start;
  gap: ${({ theme }) => theme.spacing(1)};

  > [role='alert'] {
    width: 100%;
  }
`;

export const AiConnectionDetail = styled.div`
  overflow-wrap: anywhere;
  font-size: ${({ theme }) => theme.typography.caption.fontSize};
`;

function KeyPageLink({ type }: { type: AiProviderType }) {
  const { t } = useTranslation();
  const page = keyPages[type];

  if (!page) {
    return null;
  }

  return (
    <Link
      href={page}
      target="_blank"
      rel="noreferrer"
    >
      {t('integrations.aiSettings.createKey', { host: new URL(page).host })}{' '}
      <MdOpenInNew aria-hidden />
    </Link>
  );
}

const keyHelp = ({ type }: AiSettingValues) =>
  type && keyPages[type] ? <KeyPageLink type={type} /> : undefined;

export function AiConnectionFields({ readOnly }: SectionComponentProps) {
  const { t } = useTranslation();
  const setting = useContext(AiSettingContext);
  const [apiKey, url, model] = useWatch<
    AiSettingValues,
    ['apiKey', 'url', 'model']
  >({ name: ['apiKey', 'url', 'model'] });
  const [checked, setChecked] = useState<CheckedConnection>({});
  const hasModels = !!setting && !isV0(setting);
  const hasKey = !!setting?.isApiKeySet || !!checked.apiKey;
  const checks = hasModels && hasKey && !readOnly;

  const { data, loading, error, refetch } = useQuery(AiSettingCheckDocument, {
    variables: { id: setting?.id ?? '', ...checked },
    skip: !checks,
    fetchPolicy: 'no-cache',
  });
  const check = loading ? undefined : data?.aiSettingCheck;
  const models = check?.models ?? NO_MODELS;
  const isUnknownModel =
    !!model?.trim() && models.length > 0 && !models.includes(model.trim());

  const checkEntered = () => {
    const nextKey = apiKey?.trim() || undefined;
    const nextUrl = url?.trim() ?? '';
    const checkedUrl = checked.url ?? setting?.url ?? '';

    if (
      (nextUrl && !URL.canParse(nextUrl)) ||
      (nextKey === checked.apiKey && nextUrl === checkedUrl)
    ) {
      return;
    }

    setChecked({ apiKey: nextKey, url: nextUrl });
  };

  return (
    <AiConnection>
      <div onBlur={checkEntered}>
        <Field
          name="apiKey"
          helperText={keyHelp}
        />
      </div>

      {checks && (
        <AiConnectionStatus aria-live="polite">
          {error ?
            <Alert severity="error">{humanizeError(error)}</Alert>
          : check ?
            <Alert
              severity={
                check.status === AiSettingCheckStatus.Ok ? 'success' : 'error'
              }
            >
              <div>{t(checkTexts[check.status], { count: models.length })}</div>
              {(check.message || check.url) && (
                <AiConnectionDetail>
                  {check.message || check.url}
                </AiConnectionDetail>
              )}
            </Alert>
          : null}

          <Button
            size="small"
            variant="text"
            disabled={loading}
            startIcon={loading ? <CircularProgress size={16} /> : <MdSync />}
            onClick={() => refetch()}
          >
            {loading ?
              t('integrations.aiSettings.check.running')
            : t('integrations.aiSettings.check.run')}
          </Button>
        </AiConnectionStatus>
      )}

      <Field
        name="model"
        component={bindComponent(SuggestionField, {
          suggestions: models,
          loading,
        })}
        helperText={
          isUnknownModel ?
            'integrations.aiSettings.check.unknownModel'
          : undefined
        }
      />

      <div onBlur={checkEntered}>
        <Field name="url" />
      </div>

      <Field name="systemPrompt" />
    </AiConnection>
  );
}
