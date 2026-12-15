import { useMutation, useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import {
  CreateMcpClientDocument,
  type CreateMcpClientMutation,
  McpClientsDocument,
} from '@wepublish/editor/api';
import {
  FormDrawer,
  FormDrawerPanel,
  useCreateForm,
} from '@wepublish/form/editor';
import { CanManageMcpClients } from '@wepublish/permissions';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { GeneratedToken } from '../tokens/generatedToken';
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

export function McpClientCreateForm() {
  const { t } = useTranslation();
  const [created, setCreated] = useState<Created | null>(null);
  const { data } = useQuery(McpClientsDocument);
  const [createMcpClient] = useMutation(CreateMcpClientDocument, {
    refetchQueries: [McpClientsDocument],
  });
  const mcpUrl = data?.mcpServerInfo.mcpUrl;

  const mcpClient = useCreateForm(mcpClientView, {
    title: 'mcpClients.panels.title',
    submitLabel: 'mcpClients.panels.create',
    writePermissions,
    result:
      created === null ? null : (
        <>
          <Values>
            <dt>{t('mcpClients.panels.clientId')}</dt>
            <dd>{created.client.clientId}</dd>

            <dt>{t('mcpClients.panels.redirectUri')}</dt>
            <dd>{created.client.redirectUri}</dd>

            {mcpUrl && (
              <>
                <dt>{t('mcpClients.panels.mcpUrl')}</dt>
                <dd>{mcpUrl}</dd>
              </>
            )}
          </Values>

          <GeneratedToken
            token={created.clientSecret}
            created={t('mcpClients.panels.clientSecret')}
            copy={t('mcpClients.panels.copy')}
            copied={t('mcpClients.panels.copied')}
            warning={t('mcpClients.panels.secretWarning')}
          />
        </>
      ),
    save: async values => {
      const { data } = await createMcpClient({ variables: values });

      setCreated(data?.createMcpClient ?? null);

      return null;
    },
  });

  return <FormDrawerPanel controller={mcpClient} />;
}

export function McpClientCreateRoute() {
  const navigate = useNavigate();

  return (
    <FormDrawer
      open
      onClose={() => navigate(mcpClientRoutes.list)}
      width="sm"
    >
      <McpClientCreateForm />
    </FormDrawer>
  );
}
