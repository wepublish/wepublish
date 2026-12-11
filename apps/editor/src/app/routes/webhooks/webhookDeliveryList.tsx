import { useMutation, useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import {
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  type FullWebhookDeliveryFragment,
  RedeliverFailedWebhookDeliveriesDocument,
  RedeliverWebhookDeliveryDocument,
  WebhookDeliveryListDocument,
  WebhookDeliveryStatus,
  WebhookEndpointListDocument,
} from '@wepublish/editor/api';
import { CanGetWebhooks, CanManageWebhooks } from '@wepublish/permissions';
import {
  createCheckedPermissionComponent,
  DataTable,
  DescriptionList,
  DescriptionListItem,
  enqueueSnackbar,
  getOperationNameFromDocument,
  IconButton,
  IconButtonTooltip,
  ListViewActions,
  ListViewContainer,
  ListViewHeader,
  PageTitle,
  Pagination,
  PermissionControl,
  TableWrapper,
  useListViewState,
} from '@wepublish/ui/editor';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdArrowBack, MdReplay, MdVisibility } from 'react-icons/md';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';

import { webhookRoutes } from './webhookEndpoint.view';

const statusColor = {
  [WebhookDeliveryStatus.Succeeded]: 'success',
  [WebhookDeliveryStatus.Failed]: 'error',
  [WebhookDeliveryStatus.Pending]: 'info',
} as const;

/** A delivery that has ended can be sent again; one on its way cannot. */
const REDELIVERABLE: readonly WebhookDeliveryStatus[] = [
  WebhookDeliveryStatus.Succeeded,
  WebhookDeliveryStatus.Failed,
];

const Filters = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(180px, 320px));
  gap: ${({ theme }) => theme.spacing(2)};
`;

const FilterSelect = styled(TextField)`
  .MuiInputBase-root {
    background: ${({ theme }) => theme.vars.palette.background.paper};
  }
`;

export const Code = styled.pre`
  margin: 0;
  padding: ${({ theme }) => theme.spacing(1.5, 2)};
  border: 1px solid ${({ theme }) => theme.vars.palette.divider};
  border-radius: ${({ theme }) => theme.shape.borderRadius}px;
  background: ${({ theme }) => theme.vars.palette.background.default};
  font-family: monospace;
  font-size: ${({ theme }) => theme.typography.body2.fontSize};
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 320px;
  overflow: auto;
`;

const lastAttempt = (delivery: FullWebhookDeliveryFragment) =>
  delivery.attempts[delivery.attempts.length - 1];

function WebhookDeliveryList() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const endpointId = searchParams.get('endpoint') ?? '';
  const [status, setStatus] = useState<WebhookDeliveryStatus | ''>('');
  const [activePage, setActivePage] = useState(1);
  const [opened, setOpened] = useState<FullWebhookDeliveryFragment>();
  const { limit, setLimit } = useListViewState<string>('webhookDeliveries', {
    defaultFilter: '',
    defaultSortField: 'createdAt',
  });

  const { data, loading, error } = useQuery(WebhookDeliveryListDocument, {
    variables: {
      take: limit,
      skip: (activePage - 1) * limit,
      endpointId: endpointId || undefined,
      status: status || undefined,
    },
  });
  const endpoints = useQuery(WebhookEndpointListDocument);

  const refetchQueries = [
    getOperationNameFromDocument(WebhookDeliveryListDocument),
  ];
  const [redeliver, redelivering] = useMutation(
    RedeliverWebhookDeliveryDocument,
    { refetchQueries }
  );
  const [redeliverFailed, redeliveringFailed] = useMutation(
    RedeliverFailedWebhookDeliveriesDocument,
    { refetchQueries }
  );

  const failure = error ?? redelivering.error ?? redeliveringFailed.error;

  useEffect(() => {
    if (failure) {
      enqueueSnackbar(failure.message, {
        variant: 'error',
        autoHideDuration: null,
      });
    }
  }, [failure]);

  const dateTime = (value: string) =>
    t('webhooks.overview.dateTime', { date: new Date(value) });

  const chooseEndpoint = (id: string) => {
    setSearchParams(id ? { endpoint: id } : {});
    setActivePage(1);
  };

  return (
    <>
      <ListViewContainer>
        <ListViewHeader>
          <PageTitle>{t('webhooks.deliveries.title')}</PageTitle>
        </ListViewHeader>

        <ListViewActions>
          <Button
            component={RouterLink}
            to={webhookRoutes.list}
            variant="outlined"
            startIcon={<MdArrowBack />}
          >
            {t('webhooks.deliveries.backToEndpoints')}
          </Button>

          {endpointId && (
            <PermissionControl qualifyingPermissions={[CanManageWebhooks.id]}>
              <Button
                variant="contained"
                startIcon={<MdReplay />}
                disabled={redeliveringFailed.loading}
                onClick={async () => {
                  const { data: result } = await redeliverFailed({
                    variables: {
                      id: endpointId,
                      since: new Date(0).toISOString(),
                    },
                  });

                  enqueueSnackbar(
                    t('webhooks.deliveries.redeliveredCount', {
                      count: result?.redeliverFailedWebhookDeliveries ?? 0,
                    }),
                    { variant: 'success' }
                  );
                }}
              >
                {t('webhooks.deliveries.redeliverFailed')}
              </Button>
            </PermissionControl>
          )}
        </ListViewActions>
      </ListViewContainer>

      <TableWrapper>
        <DataTable
          storageKey="webhookDeliveries"
          filters={
            <Filters>
              <FilterSelect
                select
                label={t('webhooks.deliveries.endpoint')}
                value={endpointId}
                onChange={event => chooseEndpoint(event.target.value)}
                slotProps={{
                  select: { displayEmpty: true },
                  inputLabel: { shrink: true },
                }}
              >
                <MenuItem value="">
                  {t('webhooks.deliveries.anyEndpoint')}
                </MenuItem>

                {/* Until the endpoints are read, the chosen one has no name. */}
                {endpointId && !endpoints.data && (
                  <MenuItem value={endpointId}>{endpointId}</MenuItem>
                )}

                {(endpoints.data?.webhookEndpoints ?? []).map(endpoint => (
                  <MenuItem
                    key={endpoint.id}
                    value={endpoint.id}
                  >
                    {endpoint.url}
                  </MenuItem>
                ))}
              </FilterSelect>

              <FilterSelect
                select
                label={t('webhooks.overview.status')}
                value={status}
                onChange={event => {
                  setStatus(event.target.value as WebhookDeliveryStatus | '');
                  setActivePage(1);
                }}
                slotProps={{
                  select: { displayEmpty: true },
                  inputLabel: { shrink: true },
                }}
              >
                <MenuItem value="">
                  {t('webhooks.deliveries.anyStatus')}
                </MenuItem>

                {Object.values(WebhookDeliveryStatus).map(option => (
                  <MenuItem
                    key={option}
                    value={option}
                  >
                    {t(`webhooks.deliveryStatus.${option}`)}
                  </MenuItem>
                ))}
              </FilterSelect>
            </Filters>
          }
          filterCount={(endpointId ? 1 : 0) + (status ? 1 : 0)}
          onResetFilters={() => {
            chooseEndpoint('');
            setStatus('');
          }}
          data={data?.webhookDeliveries.nodes ?? []}
          loading={loading}
          columns={[
            {
              id: 'status',
              alwaysVisible: true,
              label: t('webhooks.overview.status'),
              width: 130,
              align: 'left',
              render: row => (
                <Chip
                  size="small"
                  color={statusColor[row.status]}
                  label={t(`webhooks.deliveryStatus.${row.status}`)}
                />
              ),
              exportValue: row => t(`webhooks.deliveryStatus.${row.status}`),
            },
            {
              id: 'eventType',
              alwaysVisible: true,
              label: t('webhooks.deliveries.event'),
              width: 240,
              align: 'left',
              render: row => (
                <Stack
                  direction="row"
                  spacing={0.5}
                >
                  <span>{row.event.type}</span>

                  {row.event.isTest && (
                    <Chip
                      size="small"
                      variant="outlined"
                      label={t('webhooks.deliveries.test')}
                    />
                  )}
                </Stack>
              ),
              exportValue: row => row.event.type,
            },
            {
              id: 'endpoint',
              label: t('webhooks.deliveries.endpoint'),
              width: 300,
              align: 'left',
              render: row =>
                row.endpoint?.url ?? t('webhooks.deliveries.endpointDeleted'),
            },
            {
              id: 'answer',
              label: t('webhooks.deliveries.answer'),
              width: 160,
              align: 'left',
              render: row =>
                lastAttempt(row as FullWebhookDeliveryFragment)
                  ?.responseStatus ??
                lastAttempt(row as FullWebhookDeliveryFragment)?.error ??
                row.lastError ??
                '',
            },
            {
              id: 'attemptCount',
              label: t('webhooks.deliveries.attempts'),
              width: 110,
              align: 'left',
              render: row => row.attempts.length,
            },
            {
              id: 'createdAt',
              label: t('webhooks.deliveries.createdAt'),
              width: 180,
              align: 'left',
              render: row => dateTime(row.createdAt),
              exportValue: row => new Date(row.createdAt),
            },
            {
              id: 'action',
              label: t('action'),
              width: 90,
              align: 'center',
              fixed: true,
              render: row => (
                <IconButtonTooltip caption={t('webhooks.deliveries.details')}>
                  <IconButton
                    size="small"
                    aria-label={t('webhooks.deliveries.details')}
                    onClick={() =>
                      setOpened(row as FullWebhookDeliveryFragment)
                    }
                  >
                    <MdVisibility />
                  </IconButton>
                </IconButtonTooltip>
              ),
            },
          ]}
        />

        <Pagination
          state={{
            page: activePage,
            limit,
            setPage: setActivePage,
            setLimit: next => {
              setLimit(next);
              setActivePage(1);
            },
          }}
          totalCount={data?.webhookDeliveries.totalCount ?? 0}
        />
      </TableWrapper>

      <Dialog
        open={opened !== undefined}
        onClose={() => setOpened(undefined)}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle>{opened?.event.type}</DialogTitle>

        {opened && (
          <DialogContent>
            <Stack spacing={2}>
              <DescriptionList>
                <DescriptionListItem label={t('webhooks.overview.status')}>
                  {t(`webhooks.deliveryStatus.${opened.status}`)}
                </DescriptionListItem>

                <DescriptionListItem label={t('webhooks.deliveries.endpoint')}>
                  {opened.endpoint?.url ??
                    t('webhooks.deliveries.endpointDeleted')}
                </DescriptionListItem>

                {opened.lastError && (
                  <DescriptionListItem label={t('webhooks.deliveries.problem')}>
                    {opened.lastError}
                  </DescriptionListItem>
                )}

                <DescriptionListItem label={t('webhooks.deliveries.messageId')}>
                  <code>{opened.messageId}</code>
                </DescriptionListItem>

                <DescriptionListItem label={t('webhooks.deliveries.createdAt')}>
                  {dateTime(opened.createdAt)}
                </DescriptionListItem>

                {opened.nextAttemptAt && (
                  <DescriptionListItem
                    label={t('webhooks.deliveries.nextAttempt')}
                  >
                    {dateTime(opened.nextAttemptAt)}
                  </DescriptionListItem>
                )}
              </DescriptionList>

              <Typography variant="subtitle2">
                {t('webhooks.deliveries.payload')}
              </Typography>
              <Code>{JSON.stringify(opened.event.payload, null, 2)}</Code>

              <Typography variant="subtitle2">
                {t('webhooks.deliveries.attempts')}
              </Typography>

              {opened.attempts.length === 0 && (
                <Typography color="text.secondary">
                  {t('webhooks.deliveries.noAttempts')}
                </Typography>
              )}

              {opened.attempts.map(attempt => (
                <Stack
                  key={attempt.id}
                  spacing={0.5}
                >
                  <Typography variant="body2">
                    {t('webhooks.deliveries.attemptLine', {
                      date: new Date(attempt.startedAt),
                      status:
                        attempt.responseStatus ??
                        t('webhooks.deliveries.noAnswer'),
                      durationMs: attempt.durationMs,
                    })}
                  </Typography>

                  {(attempt.error || attempt.responseBody) && (
                    <Code>{attempt.error ?? attempt.responseBody}</Code>
                  )}
                </Stack>
              ))}
            </Stack>
          </DialogContent>
        )}

        <DialogActions>
          <Button
            variant="text"
            onClick={() => setOpened(undefined)}
          >
            {t('webhooks.panels.close')}
          </Button>

          {opened?.endpoint && REDELIVERABLE.includes(opened.status) && (
            <PermissionControl qualifyingPermissions={[CanManageWebhooks.id]}>
              <Button
                variant="contained"
                startIcon={<MdReplay />}
                disabled={redelivering.loading}
                onClick={async () => {
                  await redeliver({ variables: { id: opened.id } });
                  enqueueSnackbar(t('webhooks.deliveries.redelivered'), {
                    variant: 'success',
                  });
                  setOpened(undefined);
                }}
              >
                {t('webhooks.deliveries.redeliver')}
              </Button>
            </PermissionControl>
          )}
        </DialogActions>
      </Dialog>
    </>
  );
}

const CheckedPermissionComponent = createCheckedPermissionComponent([
  CanGetWebhooks.id,
  CanManageWebhooks.id,
])(WebhookDeliveryList);

export { CheckedPermissionComponent as WebhookDeliveryList };
