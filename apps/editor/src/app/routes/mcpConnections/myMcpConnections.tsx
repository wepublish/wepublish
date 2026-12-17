import { useQuery } from '@apollo/client/react';
import { Typography } from '@mui/material';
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

  return (
    <>
      <ListViewContainer>
        <ListViewHeader>
          <PageTitle>{t('mcpConnections.title')}</PageTitle>
          <Typography>{t('mcpConnections.info')}</Typography>
        </ListViewHeader>
      </ListViewContainer>

      <McpConnectionTable
        connections={data?.myMcpConnections ?? []}
        loading={loading && !data}
        failed={!!error && !data}
        refetchQuery="MyMcpConnections"
      />
    </>
  );
}
