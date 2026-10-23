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
  Tooltip,
} from '@mui/material';
import {
  ApiTokenListDocument,
  ApiTokenSort,
  ApiTokenStatus,
  FullApiTokenFragment,
  FullUserFragment,
  RevokeApiTokenDocument,
} from '@wepublish/editor/api';
import {
  CanCreateApiToken,
  CanGetAllApiTokens,
  CanGetApiTokens,
  CanRevokeApiToken,
} from '@wepublish/permissions';
import {
  createCheckedPermissionComponent,
  DataTable,
  enqueueSnackbar,
  getOperationNameFromDocument,
  IconButton,
  IconButtonTooltip,
  InfoTooltip,
  ListViewActions,
  ListViewContainer,
  ListViewHeader,
  PageTitle,
  Pagination,
  PermissionControl,
  TableWrapper,
  useAuthorisation,
  mapTableSortTypeToGraphQLSortOrder,
  useListViewState,
  UserSearch,
  useTableExportQuery,
} from '@wepublish/ui/editor';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdBlock, MdGeneratingTokens } from 'react-icons/md';
import { Link as RouterLink, Outlet, useNavigate } from 'react-router-dom';

const DAY_MS = 24 * 60 * 60 * 1000;
const EXPIRY_WARNING_DAYS = 30;

const Filters = styled.div`
  display: grid;
  grid-template-columns: minmax(180px, 220px) 1fr;
  align-items: start;
  gap: ${({ theme }) => theme.spacing(2)};
`;

/** Columns the list sorts by, on the server, with the API's sort for each. */
const SORTABLE_COLUMNS = [
  'status',
  'scopes',
  'owner',
  'lastUsedAt',
  'expiresAt',
] as const;

const sortOf = (column: string): ApiTokenSort | undefined => {
  switch (column) {
    case 'status':
      return ApiTokenSort.Status;
    case 'scopes':
      return ApiTokenSort.ScopeCount;
    case 'owner':
      return ApiTokenSort.Owner;
    case 'lastUsedAt':
      return ApiTokenSort.LastUsedAt;
    case 'expiresAt':
      return ApiTokenSort.ExpiresAt;
    case 'createdAt':
      return ApiTokenSort.CreatedAt;
    default:
      return undefined;
  }
};

const StatusSelect = styled(TextField)`
  .MuiInputBase-root {
    background: ${({ theme }) => theme.vars.palette.background.paper};
  }
`;

function ApiTokenList() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const { limit, setLimit, sortField, sortOrder, setSort } =
    useListViewState<string>('apiTokens', {
      defaultFilter: '',
      defaultSortField: 'createdAt',
    });
  const sort = {
    sort: sortOf(sortField),
    order: mapTableSortTypeToGraphQLSortOrder(sortOrder),
  };

  const [activePage, setActivePage] = useState(1);
  const [isConfirmationDialogOpen, setConfirmationDialogOpen] = useState(false);
  const [owner, setOwner] = useState<FullUserFragment | null>(null);
  const [status, setStatus] = useState<ApiTokenStatus | ''>('');
  const [currentToken, setCurrentToken] = useState<FullApiTokenFragment>();

  const {
    data,
    loading: isLoading,
    error,
  } = useQuery(ApiTokenListDocument, {
    variables: {
      take: limit,
      skip: (activePage - 1) * limit,
      createdById: owner?.id,
      status: status || undefined,
      ...sort,
    },
  });

  const exportApiTokens = useTableExportQuery(
    ApiTokenListDocument,
    {
      createdById: owner?.id,
      status: status || undefined,
      ...sort,
    },
    data => data.apiTokens
  );

  const [revokeApiToken, { loading: isRevoking, error: revokeError }] =
    useMutation(RevokeApiTokenDocument, {
      refetchQueries: [getOperationNameFromDocument(ApiTokenListDocument)],
    });

  useEffect(() => {
    const message = error?.message ?? revokeError?.message;

    if (message) {
      enqueueSnackbar(message, { variant: 'error', autoHideDuration: null });
    }
  }, [error, revokeError]);

  const never = t('apiTokenList.overview.never');

  const seesEveryKey = useAuthorisation(CanGetAllApiTokens.id);

  const hasExpired = (expiresAt?: string | null) =>
    Boolean(expiresAt && new Date(expiresAt).getTime() <= Date.now());

  const daysLeft = (expiresAt: string) =>
    Math.ceil((new Date(expiresAt).getTime() - Date.now()) / DAY_MS);

  return (
    <>
      <ListViewContainer>
        <ListViewHeader>
          <PageTitle>
            {t('apiTokenList.overview.apiTokens')}{' '}
            <InfoTooltip text={t('apiTokenList.overview.apiTokensInfo')} />
          </PageTitle>
        </ListViewHeader>

        <PermissionControl qualifyingPermissions={[CanCreateApiToken.id]}>
          <ListViewActions>
            <Button
              component={RouterLink}
              to="/api-tokens/generate"
              variant="contained"
              startIcon={<MdGeneratingTokens />}
            >
              {t('apiTokenList.overview.generateToken')}
            </Button>
          </ListViewActions>
        </PermissionControl>
      </ListViewContainer>

      <TableWrapper>
        <DataTable
          storageKey="apiTokens"
          filters={
            <Filters>
              <StatusSelect
                select
                label={t('apiTokenList.overview.status')}
                value={status}
                onChange={event => {
                  setStatus(event.target.value as ApiTokenStatus | '');
                  setActivePage(1);
                }}
                slotProps={{
                  select: { displayEmpty: true },
                  inputLabel: { shrink: true },
                }}
              >
                <MenuItem value="">
                  {t('apiTokenList.overview.anyStatus')}
                </MenuItem>

                {Object.values(ApiTokenStatus).map(option => (
                  <MenuItem
                    key={option}
                    value={option}
                  >
                    {t(`apiTokenList.overview.${option.toLowerCase()}`)}
                  </MenuItem>
                ))}
              </StatusSelect>

              {seesEveryKey && (
                <UserSearch
                  name="owner"
                  user={owner}
                  label={t('apiTokenList.overview.filterByOwner')}
                  onUpdateUser={user => {
                    setOwner(user ?? null);
                    setActivePage(1);
                  }}
                />
              )}
            </Filters>
          }
          filterCount={(owner ? 1 : 0) + (status ? 1 : 0)}
          onResetFilters={() => {
            setOwner(null);
            setStatus('');
            setActivePage(1);
          }}
          exportRows={exportApiTokens}
          exportTotalCount={data?.apiTokens.totalCount ?? 0}
          data={data?.apiTokens.nodes ?? []}
          sortColumn={sortField}
          sortOrder={sortOrder}
          sortable={[...SORTABLE_COLUMNS]}
          onSort={(column, order) => {
            setSort(column, order);
            setActivePage(1);
          }}
          loading={isLoading}
          columns={[
            {
              id: 'status',
              alwaysVisible: true,
              label: t('apiTokenList.overview.status'),
              width: 160,
              align: 'left',
              render: row =>
                row.revokedAt ?
                  <Chip
                    size="small"
                    color="error"
                    label={t('apiTokenList.overview.revoked')}
                  />
                : hasExpired(row.expiresAt) ?
                  <Chip
                    size="small"
                    color="warning"
                    label={t('apiTokenList.overview.expired')}
                  />
                : row.creatorState.blockedReason ?
                  <Tooltip
                    title={t(
                      `apiTokenList.overview.blockedReason.${row.creatorState.blockedReason}`
                    )}
                  >
                    <Chip
                      size="small"
                      color="error"
                      variant="outlined"
                      label={t('apiTokenList.overview.blocked')}
                    />
                  </Tooltip>
                : daysLeft(row.expiresAt) <= EXPIRY_WARNING_DAYS ?
                  <Chip
                    size="small"
                    color="warning"
                    variant="outlined"
                    label={t('apiTokenList.overview.expiresInDays', {
                      count: daysLeft(row.expiresAt),
                    })}
                  />
                : <Chip
                    size="small"
                    color="success"
                    label={t('apiTokenList.overview.active')}
                  />,
              exportValue: row =>
                row.revokedAt ? t('apiTokenList.overview.revoked')
                : hasExpired(row.expiresAt) ? t('apiTokenList.overview.expired')
                : row.creatorState.blockedReason ?
                  t('apiTokenList.overview.blocked')
                : t('apiTokenList.overview.active'),
            },
            {
              id: 'name',
              alwaysVisible: true,
              label: t('apiTokenList.overview.name'),
              width: 220,
              align: 'left',
              render: row => row.name,
            },
            {
              id: 'prefix',
              label: t('apiTokenList.overview.prefix'),
              width: 160,
              align: 'left',
              render: row => <code>{row.prefix}…</code>,
              exportValue: false,
            },
            {
              id: 'scopes',
              label: t('apiTokenList.overview.scopes'),
              width: 260,
              align: 'left',
              render: row => (
                <Stack
                  direction="row"
                  spacing={0.5}
                >
                  <Tooltip title={row.scopes.join(', ')}>
                    <Chip
                      size="small"
                      label={t('apiTokenList.overview.scopeCount', {
                        count: row.scopes.length,
                      })}
                    />
                  </Tooltip>

                  {row.creatorState.missingScopes.length > 0 && (
                    <Tooltip
                      title={t('apiTokenList.overview.missingScopesHelp', {
                        scopes: row.creatorState.missingScopes.join(', '),
                      })}
                    >
                      <Chip
                        size="small"
                        color="warning"
                        variant="outlined"
                        label={t('apiTokenList.overview.missingScopes', {
                          count: row.creatorState.missingScopes.length,
                        })}
                      />
                    </Tooltip>
                  )}
                </Stack>
              ),
              exportValue: row => row.scopes.join(', '),
            },
            {
              id: 'organization',
              label: t('apiTokenList.overview.organization'),
              width: 200,
              align: 'left',
              render: row =>
                row.organization?.name ??
                t('apiTokenList.overview.platformKey'),
            },
            ...(seesEveryKey ?
              [
                {
                  id: 'owner',
                  label: t('apiTokenList.overview.owner'),
                  width: 200,
                  align: 'left' as const,
                  render: (row: FullApiTokenFragment) =>
                    row.createdBy?.name ??
                    t('apiTokenList.overview.ownerUnknown'),
                },
              ]
            : []),
            {
              id: 'lastUsedAt',
              label: t('apiTokenList.overview.lastUsed'),
              width: 170,
              align: 'left',
              render: row =>
                row.lastUsedAt ?
                  t('apiTokenList.overview.lastUsedDate', {
                    lastUsedDate: new Date(row.lastUsedAt),
                  })
                : never,
              exportValue: row =>
                row.lastUsedAt ? new Date(row.lastUsedAt) : null,
            },
            {
              id: 'expiresAt',
              label: t('apiTokenList.overview.expires'),
              width: 170,
              align: 'left',
              render: row =>
                t('apiTokenList.overview.expiresDate', {
                  expiresDate: new Date(row.expiresAt),
                }),
              exportValue: row =>
                row.expiresAt ? new Date(row.expiresAt) : null,
            },
            {
              id: 'action',
              label: t('action'),
              width: 100,
              align: 'center',
              fixed: true,
              render: row => (
                <PermissionControl
                  qualifyingPermissions={[CanRevokeApiToken.id]}
                >
                  <IconButtonTooltip
                    caption={t('apiTokenList.overview.revoke')}
                  >
                    <IconButton
                      size="small"
                      color="error"
                      disabled={
                        Boolean(row.revokedAt) || hasExpired(row.expiresAt)
                      }
                      aria-label={t('apiTokenList.overview.revoke')}
                      onClick={() => {
                        setConfirmationDialogOpen(true);
                        setCurrentToken(row as FullApiTokenFragment);
                      }}
                    >
                      <MdBlock />
                    </IconButton>
                  </IconButtonTooltip>
                </PermissionControl>
              ),
            },
          ]}
        />

        <Pagination
          state={{
            page: activePage,
            limit,
            setPage: setActivePage,
            setLimit: limit => {
              setLimit(limit);
              setActivePage(1);
            },
          }}
          totalCount={data?.apiTokens.totalCount ?? 0}
        />
      </TableWrapper>

      <Outlet />

      <Dialog
        open={isConfirmationDialogOpen}
        onClose={() => setConfirmationDialogOpen(false)}
      >
        <DialogTitle>{t('apiTokenList.panels.revokeToken')}</DialogTitle>

        <DialogContent>
          {t('apiTokenList.panels.revokeTokenText', {
            name: currentToken?.name,
          })}
        </DialogContent>

        <DialogActions>
          <Button
            variant="text"
            onClick={() => setConfirmationDialogOpen(false)}
          >
            {t('apiTokenList.panels.cancel')}
          </Button>

          <Button
            variant="contained"
            color="error"
            disabled={isRevoking}
            onClick={async () => {
              if (!currentToken) {
                return;
              }

              await revokeApiToken({ variables: { id: currentToken.id } });
              setConfirmationDialogOpen(false);
            }}
          >
            {t('apiTokenList.panels.confirm')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

const CheckedPermissionComponent = createCheckedPermissionComponent([
  CanCreateApiToken.id,
  CanGetApiTokens.id,
  CanRevokeApiToken.id,
])(ApiTokenList);

export { CheckedPermissionComponent as ApiTokenList };
