import { useMutation, useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { Alert, Button, Typography } from '@mui/material';
import {
  type CreateMcpClientMutation,
  CreateMcpClientDocument,
  McpAccess,
  McpClientsDocument,
} from '@wepublish/editor/api';
import {
  FormDrawer,
  FormDrawerPanel,
  useCreateForm,
} from '@wepublish/form/editor';
import { CanManageMcpClients } from '@wepublish/permissions';
import {
  enqueueSnackbar,
  IconButton,
  IconButtonTooltip,
} from '@wepublish/ui/editor';
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdContentCopy } from 'react-icons/md';
import { useNavigate } from 'react-router-dom';

import { GeneratedToken } from '../tokens/generatedToken';
import { ACCESS_SCOPES } from './accessScopes';
import { applicationOf, connectionIdOf } from './applications';
import { mcpClientRoutes, mcpClientView } from './mcpClient.view';

const writePermissions = [CanManageMcpClients.id];

export const Values = styled.dl`
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: ${({ theme }) => theme.spacing(1, 2)};
  margin: 0 0 ${({ theme }) => theme.spacing(3)};

  dt {
    color: ${({ theme }) => theme.vars.palette.text.secondary};
  }

  dd {
    margin: 0;
    font-family: monospace;
    word-break: break-all;
  }
`;

type Created = CreateMcpClientMutation['createMcpClient'];

function CopyableValue({ name, value }: { name: string; value: string }) {
  const { t } = useTranslation();
  const label = t('mcpClients.panels.copyValue', { name });

  const copy = async () => {
    await navigator.clipboard.writeText(value);
    enqueueSnackbar(t('mcpClients.panels.copiedValue'), {
      variant: 'success',
      autoHideDuration: 3000,
    });
  };

  return (
    <dd>
      {value}{' '}
      <IconButtonTooltip caption={label}>
        <IconButton
          size="small"
          aria-label={label}
          onClick={copy}
        >
          <MdContentCopy />
        </IconButton>
      </IconButtonTooltip>
    </dd>
  );
}

function NextSteps({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => ref.current?.focus(), []);

  return (
    <Typography
      ref={ref}
      tabIndex={-1}
      sx={{ mb: 2, outline: 'none' }}
    >
      {children}
    </Typography>
  );
}

export type McpClientCreateFormProps = {
  readonly created: Created | null;
  readonly onCreated: (created: Created | null) => void;
  readonly onSaving: (saving: boolean) => void;
  readonly onDone: () => void;
};

export function McpClientCreateForm({
  created,
  onCreated,
  onSaving,
  onDone,
}: McpClientCreateFormProps) {
  const { t } = useTranslation();
  const { data, loading, refetch } = useQuery(McpClientsDocument);
  const [createMcpClient] = useMutation(CreateMcpClientDocument, {
    refetchQueries: [McpClientsDocument],
  });
  const info = data?.mcpServerInfo;
  const application = applicationOf(created?.client.redirectUri ?? '');
  const values = [
    ['mcpClients.panels.clientId', created?.client.clientId],
    ['mcpClients.panels.mcpUrl', info?.mcpUrl],
    [
      'mcpClients.panels.connectionId',
      connectionIdOf(created?.client.redirectUri ?? ''),
    ],
    ...(application?.asksForEndpoints && info?.issuer ?
      [
        ['mcpClients.panels.authorizationUrl', `${info.issuer}/auth`],
        ['mcpClients.panels.tokenUrl', `${info.issuer}/token`],
        [
          'mcpClients.panels.scopes',
          ACCESS_SCOPES[created?.client.maxAccess ?? McpAccess.Read]
            .filter(scope => info.scopes.includes(scope))
            .join(' '),
        ],
      ]
    : []),
  ];

  const mcpClient = useCreateForm(mcpClientView, {
    title: 'mcpClients.panels.title',
    submitLabel: 'mcpClients.panels.create',
    writePermissions,
    result:
      created === null ? null : (
        <>
          <NextSteps>
            {info?.enabled === false ?
              t('mcpClients.overview.disabled', { variable: info.disabledBy })
            : t(application?.steps ?? 'mcpClients.panels.nextSteps')}
          </NextSteps>

          {!info && !loading && (
            <Alert
              severity="error"
              sx={{ mb: 2 }}
              action={
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => refetch().catch(() => undefined)}
                >
                  {t('mcpConsent.retry')}
                </Button>
              }
            >
              {t('mcpClients.panels.urlMissing')}
            </Alert>
          )}

          <Values>
            <dt>{t('mcpClients.panels.redirectUri')}</dt>
            <dd>{created.client.redirectUri}</dd>

            {values.map(
              ([label, value]) =>
                label &&
                value && (
                  <Fragment key={label}>
                    <dt>{t(label)}</dt>
                    <CopyableValue
                      name={t(label)}
                      value={value}
                    />
                  </Fragment>
                )
            )}
          </Values>

          <GeneratedToken
            token={created.clientSecret}
            created={t('mcpClients.panels.clientSecret')}
            copy={t('mcpClients.panels.copy')}
            copied={t('mcpClients.panels.copied')}
            warning={t('mcpClients.panels.secretWarning')}
          />

          <Button
            variant="contained"
            sx={{ mt: 3 }}
            onClick={onDone}
          >
            {t('mcpClients.panels.done')}
          </Button>
        </>
      ),
    save: async ({ name, redirectUri, maxAccess, enforcePrivacyMode }) => {
      onSaving(true);

      try {
        const { data } = await createMcpClient({
          variables: { name, redirectUri, maxAccess, enforcePrivacyMode },
        });

        onCreated(data?.createMcpClient ?? null);
      } finally {
        onSaving(false);
      }

      return null;
    },
  });

  return <FormDrawerPanel controller={mcpClient} />;
}

export function McpClientCreateRoute() {
  const navigate = useNavigate();
  const [created, setCreated] = useState<Created | null>(null);
  const [saving, setSaving] = useState(false);
  const leave = () => navigate(mcpClientRoutes.list);

  return (
    <FormDrawer
      open
      onClose={leave}
      width="sm"
      keepOpen={created !== null}
      busy={saving}
    >
      <McpClientCreateForm
        created={created}
        onCreated={setCreated}
        onSaving={setSaving}
        onDone={leave}
      />
    </FormDrawer>
  );
}
