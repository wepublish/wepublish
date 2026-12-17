import { useMutation, useQuery } from '@apollo/client/react';
import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Switch,
  Typography,
} from '@mui/material';
import {
  type FullMcpClientFragment,
  McpClientsDocument,
  McpConnectionsDocument,
  RevokeMcpClientDocument,
  UpdateMcpClientDocument,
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
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdAdd, MdBlock } from 'react-icons/md';
import { Link as RouterLink, Outlet } from 'react-router-dom';

import { McpConnectionTable } from '../mcpConnections/mcpConnectionTable';
import { AccessLabel } from './accessLevels';
import { mcpClientRoutes } from './mcpClient.view';
import { PrivacyModeDialog } from './privacyMode';

const showError = (error: Error) =>
  enqueueSnackbar(humanizeError(error), {
    variant: 'error',
    autoHideDuration: 8000,
  });

function McpClientList() {
  const { t } = useTranslation();
  const [toRevoke, setToRevoke] = useState<FullMcpClientFragment | null>(null);
  const [isRevokeOpen, setIsRevokeOpen] = useState(false);
  const createRef = useRef<HTMLAnchorElement>(null);
  const hasRevoked = useRef(false);
  const { data, loading, error } = useQuery(McpClientsDocument);
  const {
    data: connected,
    loading: connectionsLoading,
    error: connectionsError,
  } = useQuery(McpConnectionsDocument, { fetchPolicy: 'cache-and-network' });
  const connections = connected?.mcpConnections ?? [];
  const [revokeMcpClient, { loading: isRevoking }] = useMutation(
    RevokeMcpClientDocument,
    {
      refetchQueries: ['McpClients', 'McpConnections'],
      onCompleted: () => {
        hasRevoked.current = true;
        setIsRevokeOpen(false);
      },
      onError: showError,
    }
  );
  const [toOpen, setToOpen] = useState<FullMcpClientFragment | null>(null);
  const [updateMcpClient, { loading: isUpdating }] = useMutation(
    UpdateMcpClientDocument,
    { refetchQueries: ['McpConnections'] }
  );

  const enforcePrivacy = async (
    { id, name }: FullMcpClientFragment,
    enforcePrivacyMode: boolean
  ) => {
    if (isUpdating) {
      return;
    }

    try {
      await updateMcpClient({ variables: { id, enforcePrivacyMode } });
      enqueueSnackbar(
        t(
          enforcePrivacyMode ?
            'mcpClients.privacy.enforced'
          : 'mcpClients.privacy.lifted',
          { name }
        ),
        { variant: 'success' }
      );
    } catch (failure) {
      showError(failure as Error);
    } finally {
      setToOpen(null);
    }
  };

  const info = data?.mcpServerInfo;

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
            ref={createRef}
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
          <Alert
            severity="info"
            sx={{ overflowWrap: 'anywhere' }}
          >
            {t('mcpClients.overview.mcpUrl')}: <code>{info.mcpUrl}</code>
            {!info.writeEnabled && <> {t('mcpClients.overview.readOnly')}</>}
          </Alert>
        : <Alert severity="warning">
            {t('mcpClients.overview.disabled', { variable: info.disabledBy })}
          </Alert>)}

      <TableWrapper>
        <DataTable
          storageKey="mcpClients"
          data={data?.mcpClients ?? []}
          loading={loading}
          emptyMessage={
            error && !data ? t('mcpClients.overview.loadFailed') : undefined
          }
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
              id: 'maxAccess',
              label: t('mcpClients.overview.maxAccess'),
              width: 240,
              align: 'left',
              render: row => <AccessLabel access={row.maxAccess} />,
            },
            {
              id: 'enforcePrivacyMode',
              label: t('mcpClients.privacy.enforce'),
              width: 270,
              align: 'left',
              render: row => (
                <Switch
                  size="small"
                  checked={row.enforcePrivacyMode}
                  disabled={Boolean(row.revokedAt)}
                  slotProps={{
                    input: {
                      'aria-label': t('mcpClients.privacy.enforceFor', {
                        name: row.name,
                      }),
                    },
                  }}
                  onChange={(_event, checked) =>
                    checked ? enforcePrivacy(row, true) : setToOpen(row)
                  }
                />
              ),
            },
            {
              id: 'connections',
              label: t('mcpClients.overview.connections'),
              width: 110,
              align: 'left',
              render: row =>
                connected ?
                  connections.filter(
                    ({ clientId }) => clientId === row.clientId
                  ).length
                : '–',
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
                    aria-label={t('mcpClients.overview.revokeFor', {
                      name: row.name,
                    })}
                    onClick={() => {
                      setToRevoke(row);
                      setIsRevokeOpen(true);
                    }}
                  >
                    <MdBlock />
                  </IconButton>
                </IconButtonTooltip>
              ),
            },
          ]}
        />
      </TableWrapper>

      <Typography
        variant="h6"
        component="h2"
        sx={{ mt: 4, mb: 1 }}
      >
        {t('mcpConnections.titleAll')}
      </Typography>

      <McpConnectionTable
        connections={connections}
        loading={connectionsLoading && !connected}
        failed={!!connectionsError && !connected}
        refetchQuery="McpConnections"
        showPerson
      />

      <Outlet />

      <PrivacyModeDialog
        open={toOpen !== null}
        texts="mcpClients.privacy"
        note="mcpClients.privacy.offExisting"
        busy={isUpdating}
        onKeep={() => setToOpen(null)}
        onSwitchOff={() => toOpen && enforcePrivacy(toOpen, false)}
      />

      <Dialog
        open={isRevokeOpen}
        onClose={isRevoking ? undefined : () => setIsRevokeOpen(false)}
        slotProps={{
          transition: {
            onExited: () => {
              if (hasRevoked.current) {
                hasRevoked.current = false;
                createRef.current?.focus();
              }
            },
          },
        }}
      >
        <DialogTitle>{t('mcpClients.panels.revokeTitle')}</DialogTitle>

        <DialogContent sx={{ overflowWrap: 'anywhere' }}>
          {t('mcpClients.panels.revokeText', { name: toRevoke?.name })}
        </DialogContent>

        <DialogActions>
          <Button
            variant="text"
            disabled={isRevoking}
            onClick={() => setIsRevokeOpen(false)}
          >
            {t('mcpClients.panels.cancel')}
          </Button>

          <Button
            variant="contained"
            color="error"
            loading={isRevoking}
            onClick={() =>
              isRevokeOpen &&
              toRevoke &&
              revokeMcpClient({ variables: { id: toRevoke.id } })
            }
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
