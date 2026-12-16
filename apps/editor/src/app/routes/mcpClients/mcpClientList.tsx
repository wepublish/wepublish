import { useMutation, useQuery } from '@apollo/client/react';
import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from '@mui/material';
import {
  type FullMcpClientFragment,
  type McpAccess,
  McpClientsDocument,
  RevokeMcpClientDocument,
} from '@wepublish/editor/api';
import { CanManageMcpClients } from '@wepublish/permissions';
import {
  createCheckedPermissionComponent,
  DataTable,
  enqueueSnackbar,
  humanizeError,
  IconButton,
  IconButtonTooltip,
  InfoTooltip,
  ListViewActions,
  ListViewContainer,
  ListViewHeader,
  PageTitle,
  TableWrapper,
} from '@wepublish/ui/editor';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdAdd, MdBlock } from 'react-icons/md';
import { Link as RouterLink, Outlet } from 'react-router-dom';

import { mcpClientRoutes } from './mcpClient.view';

const ACCESS_LABELS: Record<McpAccess, string> = {
  read: 'mcpClients.access.read',
  write: 'mcpClients.access.write',
  dangerous: 'mcpClients.access.dangerous',
};

function McpClientList() {
  const { t } = useTranslation();
  const [toRevoke, setToRevoke] = useState<FullMcpClientFragment | null>(null);
  const { data, loading, error } = useQuery(McpClientsDocument);
  const [revokeMcpClient, { loading: isRevoking, error: revokeError }] =
    useMutation(RevokeMcpClientDocument, {
      refetchQueries: [McpClientsDocument],
    });
  const info = data?.mcpServerInfo;

  useEffect(() => {
    const failed = error ?? revokeError;

    if (failed) {
      enqueueSnackbar(humanizeError(failed), {
        variant: 'error',
        autoHideDuration: 8000,
      });
    }
  }, [error, revokeError]);

  return (
    <>
      <ListViewContainer>
        <ListViewHeader>
          <PageTitle>
            {t('mcpClients.overview.title')}{' '}
            <InfoTooltip text={t('mcpClients.overview.info')} />
          </PageTitle>
        </ListViewHeader>

        <ListViewActions>
          <Button
            component={RouterLink}
            to={mcpClientRoutes.create}
            variant="contained"
            startIcon={<MdAdd />}
          >
            {t('mcpClients.overview.create')}
          </Button>
        </ListViewActions>
      </ListViewContainer>

      {info &&
        (info.enabled ?
          <Alert severity="info">
            {t('mcpClients.overview.mcpUrl')}: <code>{info.mcpUrl}</code>
            {' · '}
            {info.writeEnabled ?
              t('mcpClients.overview.writeEnabled')
            : t('mcpClients.overview.readOnly')}
          </Alert>
        : <Alert severity="warning">
            {t('mcpClients.overview.disabled')}
          </Alert>)}

      <TableWrapper>
        <DataTable
          storageKey="mcpClients"
          data={data?.mcpClients ?? []}
          loading={loading}
          columns={[
            {
              id: 'status',
              alwaysVisible: true,
              label: t('mcpClients.overview.status'),
              width: 120,
              align: 'left',
              render: row =>
                row.revokedAt ?
                  <Chip
                    size="small"
                    color="error"
                    label={t('mcpClients.overview.revoked')}
                  />
                : <Chip
                    size="small"
                    color="success"
                    label={t('mcpClients.overview.active')}
                  />,
            },
            {
              id: 'name',
              alwaysVisible: true,
              label: t('mcpClients.overview.name'),
              width: 200,
              align: 'left',
              render: row => row.name,
            },
            {
              id: 'clientId',
              label: t('mcpClients.overview.clientId'),
              width: 220,
              align: 'left',
              render: row => <code>{row.clientId}</code>,
            },
            {
              id: 'redirectUri',
              label: t('mcpClients.overview.redirectUri'),
              width: 360,
              align: 'left',
              render: row => row.redirectUri,
            },
            {
              id: 'maxAccess',
              label: t('mcpClients.overview.maxAccess'),
              width: 200,
              align: 'left',
              render: row => t(ACCESS_LABELS[row.maxAccess]),
            },
            {
              id: 'createdAt',
              label: t('mcpClients.overview.createdAt'),
              width: 170,
              align: 'left',
              render: row =>
                t('mcpClients.overview.createdAtDate', {
                  createdAt: new Date(row.createdAt),
                }),
            },
            {
              id: 'action',
              label: t('action'),
              width: 100,
              align: 'center',
              fixed: true,
              render: row => (
                <IconButtonTooltip caption={t('mcpClients.overview.revoke')}>
                  <IconButton
                    size="small"
                    color="error"
                    disabled={Boolean(row.revokedAt)}
                    aria-label={t('mcpClients.overview.revoke')}
                    onClick={() => setToRevoke(row)}
                  >
                    <MdBlock />
                  </IconButton>
                </IconButtonTooltip>
              ),
            },
          ]}
        />
      </TableWrapper>

      <Outlet />

      <Dialog
        open={toRevoke !== null}
        onClose={() => setToRevoke(null)}
      >
        <DialogTitle>{t('mcpClients.panels.revokeTitle')}</DialogTitle>

        <DialogContent>
          {t('mcpClients.panels.revokeText', { name: toRevoke?.name })}
        </DialogContent>

        <DialogActions>
          <Button
            variant="text"
            onClick={() => setToRevoke(null)}
          >
            {t('mcpClients.panels.cancel')}
          </Button>

          <Button
            variant="contained"
            color="error"
            disabled={isRevoking}
            onClick={async () => {
              if (!toRevoke) {
                return;
              }

              await revokeMcpClient({ variables: { id: toRevoke.id } });
              setToRevoke(null);
            }}
          >
            {t('mcpClients.panels.confirmRevoke')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

const CheckedPermissionComponent = createCheckedPermissionComponent([
  CanManageMcpClients.id,
])(McpClientList);

export { CheckedPermissionComponent as McpClientList };
