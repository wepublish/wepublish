import { useMutation, useQuery } from '@apollo/client/react';
import {
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
} from '@mui/material';
import {
  type FullWebhookEndpointFragment,
  DeleteWebhookEndpointDocument,
  PauseWebhookEndpointDocument,
  ResumeWebhookEndpointDocument,
  RotateWebhookEndpointSecretDocument,
  SendWebhookTestEventDocument,
  WebhookEndpointListDocument,
  WebhookEndpointStatus,
} from '@wepublish/editor/api';
import { CanGetWebhooks, CanManageWebhooks } from '@wepublish/permissions';
import {
  createCheckedPermissionComponent,
  DataTable,
  enqueueSnackbar,
  getOperationNameFromDocument,
  IconButton,
  IconButtonTooltip,
  InfoTooltip,
  Link,
  ListViewActions,
  ListViewContainer,
  ListViewHeader,
  PageTitle,
  PermissionControl,
  TableWrapper,
} from '@wepublish/ui/editor';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MdAdd,
  MdDelete,
  MdKey,
  MdPause,
  MdPlayArrow,
  MdSend,
} from 'react-icons/md';
import { Link as RouterLink } from 'react-router-dom';

import { webhookRoutes } from './webhookEndpoint.view';
import { SigningSecret, WebhookEndpointDrawer } from './webhookEndpointDrawer';

const statusColor = {
  [WebhookEndpointStatus.Active]: 'success',
  [WebhookEndpointStatus.Paused]: 'warning',
  [WebhookEndpointStatus.Disabled]: 'error',
} as const;

type Pending = {
  readonly action: 'delete' | 'rotate' | 'test';
  readonly endpoint: FullWebhookEndpointFragment;
};

function WebhookEndpointList() {
  const { t } = useTranslation();
  const [pending, setPending] = useState<Pending>();
  const [rotatedSecret, setRotatedSecret] = useState<string>();
  const [testEventType, setTestEventType] = useState('');

  const refetchQueries = [
    getOperationNameFromDocument(WebhookEndpointListDocument),
  ];
  const { data, loading, error } = useQuery(WebhookEndpointListDocument);
  const [pause, pausing] = useMutation(PauseWebhookEndpointDocument, {
    refetchQueries,
  });
  const [resume, resuming] = useMutation(ResumeWebhookEndpointDocument, {
    refetchQueries,
  });
  const [remove, removing] = useMutation(DeleteWebhookEndpointDocument, {
    refetchQueries,
  });
  const [rotate, rotating] = useMutation(RotateWebhookEndpointSecretDocument, {
    refetchQueries,
  });
  const [sendTest, sendingTest] = useMutation(SendWebhookTestEventDocument);

  const failure =
    error ??
    pausing.error ??
    resuming.error ??
    removing.error ??
    rotating.error ??
    sendingTest.error;

  useEffect(() => {
    if (failure) {
      enqueueSnackbar(failure.message, {
        variant: 'error',
        autoHideDuration: null,
      });
    }
  }, [failure]);

  const close = () => {
    setPending(undefined);
    setRotatedSecret(undefined);
    setTestEventType('');
  };

  const open = (
    action: Pending['action'],
    endpoint: FullWebhookEndpointFragment
  ) => {
    setPending({ action, endpoint });
    setTestEventType(endpoint.eventTypes[0] ?? '');
  };

  const busy =
    pausing.loading ||
    resuming.loading ||
    removing.loading ||
    rotating.loading ||
    sendingTest.loading;

  return (
    <>
      <ListViewContainer>
        <ListViewHeader>
          <PageTitle>
            {t('webhooks.overview.title')}{' '}
            <InfoTooltip text={t('webhooks.overview.info')} />
          </PageTitle>
        </ListViewHeader>

        <ListViewActions>
          <Button
            component={RouterLink}
            to={webhookRoutes.events}
            variant="outlined"
          >
            {t('webhooks.overview.events')}
          </Button>

          <Button
            component={RouterLink}
            to={webhookRoutes.deliveries}
            variant="outlined"
          >
            {t('webhooks.overview.deliveries')}
          </Button>

          <PermissionControl qualifyingPermissions={[CanManageWebhooks.id]}>
            <Button
              component={RouterLink}
              to={webhookRoutes.create}
              variant="contained"
              startIcon={<MdAdd />}
            >
              {t('webhooks.overview.create')}
            </Button>
          </PermissionControl>
        </ListViewActions>
      </ListViewContainer>

      <TableWrapper>
        <DataTable
          storageKey="webhookEndpoints"
          data={data?.webhookEndpoints ?? []}
          loading={loading}
          columns={[
            {
              id: 'status',
              alwaysVisible: true,
              label: t('webhooks.overview.status'),
              width: 130,
              align: 'left',
              render: row => (
                <Tooltip title={row.statusReason ?? ''}>
                  <Chip
                    size="small"
                    color={statusColor[row.status]}
                    variant={row.failingSince ? 'outlined' : 'filled'}
                    label={t(`webhooks.status.${row.status}`)}
                  />
                </Tooltip>
              ),
              exportValue: row => t(`webhooks.status.${row.status}`),
            },
            {
              id: 'url',
              alwaysVisible: true,
              label: t('webhooks.overview.url'),
              width: 320,
              align: 'left',
              render: row => (
                <Link to={`/webhooks/edit/${row.id}`}>{row.url}</Link>
              ),
              exportValue: row => row.url,
            },
            {
              id: 'description',
              label: t('webhooks.overview.description'),
              width: 200,
              align: 'left',
              render: row => row.description,
            },
            {
              id: 'eventTypes',
              label: t('webhooks.overview.eventTypes'),
              width: 260,
              align: 'left',
              render: row => (
                <Stack
                  direction="row"
                  spacing={0.5}
                >
                  {row.eventTypes.length === 1 ?
                    <Chip
                      size="small"
                      label={row.eventTypes[0]}
                    />
                  : <Tooltip title={row.eventTypes.join(', ')}>
                      <Chip
                        size="small"
                        label={t('webhooks.overview.eventTypeCount', {
                          count: row.eventTypes.length,
                        })}
                      />
                    </Tooltip>
                  }

                  {row.includePersonalData && (
                    <Tooltip title={t('webhooks.overview.personalDataHelp')}>
                      <Chip
                        size="small"
                        color="warning"
                        variant="outlined"
                        label={t('webhooks.overview.personalData')}
                      />
                    </Tooltip>
                  )}
                </Stack>
              ),
              exportValue: row => row.eventTypes.join(', '),
            },
            {
              id: 'createdBy',
              label: t('webhooks.overview.sendsFor'),
              width: 180,
              align: 'left',
              render: row =>
                row.createdBy?.name ?? t('webhooks.overview.creatorUnknown'),
            },
            {
              id: 'failingSince',
              label: t('webhooks.overview.failingSince'),
              width: 180,
              align: 'left',
              render: row =>
                row.failingSince ?
                  t('webhooks.overview.dateTime', {
                    date: new Date(row.failingSince),
                  })
                : '',
              exportValue: row =>
                row.failingSince ? new Date(row.failingSince) : null,
            },
            {
              id: 'action',
              label: t('action'),
              width: 190,
              align: 'center',
              fixed: true,
              render: row => (
                <PermissionControl
                  qualifyingPermissions={[CanManageWebhooks.id]}
                >
                  {row.status === WebhookEndpointStatus.Active ?
                    <IconButtonTooltip caption={t('webhooks.overview.pause')}>
                      <IconButton
                        size="small"
                        disabled={busy}
                        aria-label={t('webhooks.overview.pause')}
                        onClick={() => pause({ variables: { id: row.id } })}
                      >
                        <MdPause />
                      </IconButton>
                    </IconButtonTooltip>
                  : <IconButtonTooltip caption={t('webhooks.overview.resume')}>
                      <IconButton
                        size="small"
                        disabled={busy}
                        aria-label={t('webhooks.overview.resume')}
                        onClick={() => resume({ variables: { id: row.id } })}
                      >
                        <MdPlayArrow />
                      </IconButton>
                    </IconButtonTooltip>
                  }

                  <IconButtonTooltip caption={t('webhooks.overview.sendTest')}>
                    <IconButton
                      size="small"
                      disabled={row.status !== WebhookEndpointStatus.Active}
                      aria-label={t('webhooks.overview.sendTest')}
                      onClick={() =>
                        open('test', row as FullWebhookEndpointFragment)
                      }
                    >
                      <MdSend />
                    </IconButton>
                  </IconButtonTooltip>

                  <IconButtonTooltip
                    caption={t('webhooks.overview.rotateSecret')}
                  >
                    <IconButton
                      size="small"
                      aria-label={t('webhooks.overview.rotateSecret')}
                      onClick={() =>
                        open('rotate', row as FullWebhookEndpointFragment)
                      }
                    >
                      <MdKey />
                    </IconButton>
                  </IconButtonTooltip>

                  <IconButtonTooltip caption={t('webhooks.overview.delete')}>
                    <IconButton
                      size="small"
                      color="error"
                      aria-label={t('webhooks.overview.delete')}
                      onClick={() =>
                        open('delete', row as FullWebhookEndpointFragment)
                      }
                    >
                      <MdDelete />
                    </IconButton>
                  </IconButtonTooltip>
                </PermissionControl>
              ),
            },
          ]}
        />
      </TableWrapper>

      <WebhookEndpointDrawer />

      <Dialog
        open={pending?.action === 'delete'}
        onClose={close}
      >
        <DialogTitle>{t('webhooks.panels.deleteEndpoint')}</DialogTitle>

        <DialogContent>
          <DialogContentText>
            {t('webhooks.panels.deleteEndpointText', {
              url: pending?.endpoint.url,
            })}
          </DialogContentText>
        </DialogContent>

        <DialogActions>
          <Button
            variant="text"
            onClick={close}
          >
            {t('webhooks.panels.cancel')}
          </Button>

          <Button
            variant="contained"
            color="error"
            disabled={busy}
            onClick={async () => {
              if (!pending) {
                return;
              }

              await remove({ variables: { id: pending.endpoint.id } });
              close();
            }}
          >
            {t('webhooks.panels.confirmDelete')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={pending?.action === 'rotate'}
        onClose={close}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{t('webhooks.panels.rotateSecret')}</DialogTitle>

        <DialogContent>
          {rotatedSecret ?
            <SigningSecret
              secret={rotatedSecret}
              created={t('webhooks.panels.rotated')}
            />
          : <DialogContentText>
              {t('webhooks.panels.rotateSecretText', {
                url: pending?.endpoint.url,
              })}
            </DialogContentText>
          }
        </DialogContent>

        <DialogActions>
          <Button
            variant="text"
            onClick={close}
          >
            {rotatedSecret ?
              t('webhooks.panels.close')
            : t('webhooks.panels.cancel')}
          </Button>

          {!rotatedSecret && (
            <Button
              variant="contained"
              disabled={busy}
              onClick={async () => {
                if (!pending) {
                  return;
                }

                const { data: rotated } = await rotate({
                  variables: { id: pending.endpoint.id },
                });

                setRotatedSecret(rotated?.rotateWebhookEndpointSecret.secret);
              }}
            >
              {t('webhooks.panels.rotate')}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      <Dialog
        open={pending?.action === 'test'}
        onClose={close}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{t('webhooks.panels.sendTest')}</DialogTitle>

        <DialogContent>
          <Stack
            spacing={2}
            sx={{ pt: 1 }}
          >
            <DialogContentText>
              {t('webhooks.panels.sendTestText', {
                url: pending?.endpoint.url,
              })}
            </DialogContentText>

            <TextField
              select
              label={t('webhooks.panels.eventType')}
              value={testEventType}
              onChange={event => setTestEventType(event.target.value)}
            >
              {(pending?.endpoint.eventTypes ?? []).map(type => (
                <MenuItem
                  key={type}
                  value={type}
                >
                  {type}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        </DialogContent>

        <DialogActions>
          <Button
            variant="text"
            onClick={close}
          >
            {t('webhooks.panels.cancel')}
          </Button>

          <Button
            variant="contained"
            disabled={busy || !testEventType}
            onClick={async () => {
              if (!pending) {
                return;
              }

              await sendTest({
                variables: {
                  id: pending.endpoint.id,
                  eventType: testEventType,
                },
              });
              enqueueSnackbar(t('webhooks.panels.testQueued'), {
                variant: 'success',
              });
              close();
            }}
          >
            {t('webhooks.panels.send')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

const CheckedPermissionComponent = createCheckedPermissionComponent([
  CanGetWebhooks.id,
  CanManageWebhooks.id,
])(WebhookEndpointList);

export { CheckedPermissionComponent as WebhookEndpointList };
