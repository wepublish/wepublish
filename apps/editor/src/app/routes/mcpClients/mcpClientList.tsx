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
  Tooltip,
  Typography,
} from '@mui/material';
import {
  type FullMcpClientFragment,
  McpClientsDocument,
  McpConnectionsDocument,
  PauseAllMcpClientsDocument,
  PauseMcpClientDocument,
  ResumeAllMcpClientsDocument,
  ResumeMcpClientDocument,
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
import {
  MdAdd,
  MdBlock,
  MdPause,
  MdPauseCircleOutline,
  MdPlayArrow,
  MdPlayCircleOutline,
} from 'react-icons/md';
import { Link as RouterLink, Outlet } from 'react-router-dom';

import { McpConnectionTable } from '../mcpConnections/mcpConnectionTable';
import { AccessLabel } from './accessLevels';
import { mcpClientRoutes } from './mcpClient.view';
import {
  LoadChart,
  LoadCount,
  McpLoadSummary,
  peakOf,
  useLoadFormat,
  useMcpClientLoad,
} from './mcpClientLoad';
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
  const [toPause, setToPause] = useState<FullMcpClientFragment | null>(null);
  const [isPauseOpen, setIsPauseOpen] = useState(false);
  const [toPauseAll, setToPauseAll] = useState(0);
  const [isPauseAllOpen, setIsPauseAllOpen] = useState(false);
  const hasPausedAll = useRef(false);
  const [pauseMcpClient, { loading: isPausing }] = useMutation(
    PauseMcpClientDocument,
    { refetchQueries: ['McpConnections'] }
  );
  const [resumeMcpClient, { loading: isResuming }] = useMutation(
    ResumeMcpClientDocument,
    { refetchQueries: ['McpConnections'] }
  );
  const [pauseAllMcpClients, { loading: isPausingAll }] = useMutation(
    PauseAllMcpClientsDocument,
    { refetchQueries: ['McpClients', 'McpConnections'] }
  );
  const [toResumeAll, setToResumeAll] = useState(0);
  const [isResumeAllOpen, setIsResumeAllOpen] = useState(false);
  const hasResumedAll = useRef(false);
  const [resumeAllMcpClients, { loading: isResumingAll }] = useMutation(
    ResumeAllMcpClientsDocument,
    { refetchQueries: ['McpClients', 'McpConnections'] }
  );
  const isChangingPause = isPausing || isResuming;
  const activeCount = (data?.mcpClients ?? []).filter(
    ({ revokedAt, pausedAt }) => !revokedAt && !pausedAt
  ).length;
  const pausedCount = (data?.mcpClients ?? []).filter(
    ({ revokedAt, pausedAt }) => !revokedAt && pausedAt
  ).length;
  const { load, failed: loadFailed } = useMcpClientLoad();
  const loadOf = (clientId: string) =>
    load?.clients.find(entry => entry.clientId === clientId);
  const scale = Math.max(
    1,
    ...(load?.clients ?? []).map(({ minutes }) => peakOf(minutes))
  );
  const format = useLoadFormat();

  const changePause = async (client: FullMcpClientFragment) => {
    const resume = Boolean(client.pausedAt);

    try {
      if (resume) {
        await resumeMcpClient({ variables: { id: client.id } });
      } else {
        await pauseMcpClient({ variables: { id: client.id } });
      }

      enqueueSnackbar(
        t(resume ? 'mcpClients.pause.resumed' : 'mcpClients.pause.paused', {
          name: client.name,
        }),
        { variant: 'success' }
      );
    } catch (failure) {
      showError(failure as Error);
    } finally {
      setIsPauseOpen(false);
    }
  };

  const pauseAll = async () => {
    try {
      const { data: answer } = await pauseAllMcpClients();
      hasPausedAll.current = true;
      enqueueSnackbar(
        t('mcpClients.pause.pausedAll', {
          count: answer?.pauseAllMcpClients ?? 0,
        }),
        { variant: 'success' }
      );
    } catch (failure) {
      showError(failure as Error);
    } finally {
      setIsPauseAllOpen(false);
    }
  };

  const resumeAll = async () => {
    try {
      const { data: answer } = await resumeAllMcpClients();
      hasResumedAll.current = true;
      enqueueSnackbar(
        t('mcpClients.pause.resumedAll', {
          count: answer?.resumeAllMcpClients ?? 0,
        }),
        { variant: 'success' }
      );
    } catch (failure) {
      showError(failure as Error);
    } finally {
      setIsResumeAllOpen(false);
    }
  };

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
    <div style={{ flexShrink: 0 }}>
      <ListViewContainer>
        <ListViewHeader>
          <PageTitle>
            {t('mcpClients.overview.title')}{' '}
            <InfoTooltip text={t('mcpClients.overview.info')} />
          </PageTitle>
        </ListViewHeader>

        <ListViewActions>
          <Button
            variant="outlined"
            color="warning"
            startIcon={<MdPauseCircleOutline />}
            disabled={!activeCount}
            onClick={() => {
              setToPauseAll(activeCount);
              setIsPauseAllOpen(true);
            }}
          >
            {t('mcpClients.pause.pauseAll')}
          </Button>

          <Button
            variant="outlined"
            startIcon={<MdPlayCircleOutline />}
            disabled={!pausedCount}
            onClick={() => {
              setToResumeAll(pausedCount);
              setIsResumeAllOpen(true);
            }}
          >
            {t('mcpClients.pause.resumeAll')}
          </Button>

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

      <McpLoadSummary
        load={load}
        failed={loadFailed}
      />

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
              width: 260,
              align: 'left',
              render: row =>
                row.revokedAt ?
                  <Chip
                    size="small"
                    label={t('mcpClients.overview.revoked')}
                  />
                : row.pausedAt ?
                  <Tooltip
                    title={t('mcpClients.overview.pausedSince', {
                      pausedAt: new Date(row.pausedAt),
                    })}
                  >
                    <Chip
                      size="small"
                      color="warning"
                      tabIndex={0}
                      label={t('mcpClients.overview.paused', {
                        pausedAt: new Date(row.pausedAt),
                      })}
                    />
                  </Tooltip>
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
              id: 'load',
              label: t('mcpClients.load.chartColumn'),
              width: 160,
              align: 'left',
              exportValue: false,
              render: row =>
                load ?
                  <LoadChart
                    minutes={loadOf(row.clientId)?.minutes ?? []}
                    scale={scale}
                  />
                : '–',
            },
            {
              id: 'callsHour',
              label: t('mcpClients.load.callsHour'),
              width: 120,
              align: 'right',
              render: row => (
                <LoadCount
                  value={load && (loadOf(row.clientId)?.lastHour.calls ?? 0)}
                />
              ),
            },
            {
              id: 'callsDay',
              label: t('mcpClients.load.callsDay'),
              width: 130,
              align: 'right',
              render: row => (
                <LoadCount
                  value={load && (loadOf(row.clientId)?.lastDay.calls ?? 0)}
                />
              ),
            },
            {
              id: 'errors',
              label: t('mcpClients.load.errorsDay'),
              width: 130,
              align: 'right',
              render: row => (
                <LoadCount
                  tone="error"
                  value={load && (loadOf(row.clientId)?.lastDay.errors ?? 0)}
                />
              ),
            },
            {
              id: 'refused',
              label: t('mcpClients.load.refusedDay'),
              width: 160,
              align: 'right',
              render: row => (
                <LoadCount
                  tone="warning"
                  value={load && (loadOf(row.clientId)?.lastDay.refused ?? 0)}
                />
              ),
            },
            {
              id: 'duration',
              label: t('mcpClients.load.durationDay'),
              width: 160,
              align: 'right',
              render: row =>
                load ? format.duration(loadOf(row.clientId)?.lastDay) : '–',
            },
            {
              id: 'lastUsed',
              label: t('mcpClients.load.lastUsed'),
              width: 190,
              align: 'left',
              render: row =>
                load ? format.lastUsed(loadOf(row.clientId)?.lastUsedAt) : '–',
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
              width: 260,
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
              width: 220,
              align: 'left',
              render: row =>
                t('mcpClients.overview.createdAtDate', {
                  createdAt: new Date(row.createdAt),
                }),
            },
            {
              id: 'action',
              label: t('action'),
              width: 120,
              align: 'center',
              fixed: true,
              render: row => (
                <>
                  <IconButtonTooltip
                    caption={t(
                      row.pausedAt ?
                        'mcpClients.pause.resume'
                      : 'mcpClients.pause.pause'
                    )}
                  >
                    <IconButton
                      size="small"
                      disabled={Boolean(row.revokedAt)}
                      aria-label={t(
                        row.pausedAt ?
                          'mcpClients.pause.resumeFor'
                        : 'mcpClients.pause.pauseFor',
                        { name: row.name }
                      )}
                      onClick={() => {
                        setToPause(row);
                        setIsPauseOpen(true);
                      }}
                    >
                      {row.pausedAt ?
                        <MdPlayArrow />
                      : <MdPause />}
                    </IconButton>
                  </IconButtonTooltip>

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
                </>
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
        open={isPauseOpen}
        onClose={isChangingPause ? undefined : () => setIsPauseOpen(false)}
      >
        <DialogTitle>
          {t(
            toPause?.pausedAt ?
              'mcpClients.pause.resumeTitle'
            : 'mcpClients.pause.pauseTitle'
          )}
        </DialogTitle>

        <DialogContent sx={{ overflowWrap: 'anywhere' }}>
          {toPause?.pausedAt ?
            t('mcpClients.pause.resumeText', { name: toPause.name })
          : <>
              <Typography sx={{ mb: 2 }}>
                {t('mcpClients.pause.pauseText', { name: toPause?.name })}
              </Typography>
              <Typography>{t('mcpClients.pause.pauseRevokeHint')}</Typography>
            </>
          }
        </DialogContent>

        <DialogActions>
          <Button
            variant="text"
            disabled={isChangingPause}
            onClick={() => setIsPauseOpen(false)}
          >
            {t('mcpClients.panels.cancel')}
          </Button>

          <Button
            variant="contained"
            color={toPause?.pausedAt ? 'primary' : 'warning'}
            loading={isChangingPause}
            onClick={() => {
              if (isPauseOpen && toPause) {
                void changePause(toPause);
              }
            }}
          >
            {t(
              toPause?.pausedAt ?
                'mcpClients.pause.confirmResume'
              : 'mcpClients.pause.confirmPause'
            )}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={isPauseAllOpen}
        onClose={isPausingAll ? undefined : () => setIsPauseAllOpen(false)}
        slotProps={{
          transition: {
            onExited: () => {
              if (hasPausedAll.current) {
                hasPausedAll.current = false;
                createRef.current?.focus();
              }
            },
          },
        }}
      >
        <DialogTitle>{t('mcpClients.pause.pauseAllTitle')}</DialogTitle>

        <DialogContent>
          {t('mcpClients.pause.pauseAllText', { count: toPauseAll })}
        </DialogContent>

        <DialogActions>
          <Button
            variant="text"
            disabled={isPausingAll}
            onClick={() => setIsPauseAllOpen(false)}
          >
            {t('mcpClients.panels.cancel')}
          </Button>

          <Button
            variant="contained"
            color="warning"
            loading={isPausingAll}
            onClick={() => {
              if (isPauseAllOpen) {
                void pauseAll();
              }
            }}
          >
            {t('mcpClients.pause.confirmPauseAll')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={isResumeAllOpen}
        onClose={isResumingAll ? undefined : () => setIsResumeAllOpen(false)}
        slotProps={{
          transition: {
            onExited: () => {
              if (hasResumedAll.current) {
                hasResumedAll.current = false;
                createRef.current?.focus();
              }
            },
          },
        }}
      >
        <DialogTitle>{t('mcpClients.pause.resumeAllTitle')}</DialogTitle>

        <DialogContent>
          {t('mcpClients.pause.resumeAllText', { count: toResumeAll })}
        </DialogContent>

        <DialogActions>
          <Button
            variant="text"
            disabled={isResumingAll}
            onClick={() => setIsResumeAllOpen(false)}
          >
            {t('mcpClients.panels.cancel')}
          </Button>

          <Button
            variant="contained"
            loading={isResumingAll}
            onClick={() => {
              if (isResumeAllOpen) {
                void resumeAll();
              }
            }}
          >
            {t('mcpClients.pause.confirmResumeAll')}
          </Button>
        </DialogActions>
      </Dialog>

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
    </div>
  );
}

const CheckedPermissionComponent = createCheckedPermissionComponent([
  CanManageMcpClients.id,
])(McpClientList);

export { CheckedPermissionComponent as McpClientList };
