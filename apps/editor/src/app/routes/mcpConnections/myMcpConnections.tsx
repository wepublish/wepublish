import { useQuery } from '@apollo/client/react';
import { Alert, Stack, Typography } from '@mui/material';
import { MyMcpConnectionsDocument } from '@wepublish/editor/api';
import {
  ListViewContainer,
  ListViewHeader,
  PageTitle,
} from '@wepublish/ui/editor';
import { useTranslation } from 'react-i18next';

import { McpConnectionTable } from './mcpConnectionTable';

export function MyMcpConnections() {
  const { t } = useTranslation();
  const { data, loading, error } = useQuery(MyMcpConnectionsDocument, {
    fetchPolicy: 'cache-and-network',
  });
  const paused = (data?.myMcpConnections ?? []).filter(
    ({ clientPausedAt }) => clientPausedAt
  );

  return (
    <>
      <ListViewContainer>
        <ListViewHeader>
          <Stack spacing={1}>
            <PageTitle>{t('mcpConnections.title')}</PageTitle>
            <Typography sx={{ maxWidth: 720 }}>
              {t('mcpConnections.info')}
            </Typography>
          </Stack>
        </ListViewHeader>
      </ListViewContainer>

      {paused.map(({ id, clientName }) => (
        <Alert
          key={id}
          severity="warning"
          sx={{ mb: 2 }}
        >
          {t('mcpConnections.pausedInfo', { client: clientName })}
        </Alert>
      ))}

      <McpConnectionTable
        connections={data?.myMcpConnections ?? []}
        loading={loading && !data}
        failed={!!error && !data}
        refetchQuery="MyMcpConnections"
      />
    </>
  );
}
