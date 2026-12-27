import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import {
  Alert,
  Checkbox,
  Chip,
  FormControlLabel,
  InputAdornment,
  MenuItem,
  TextField,
} from '@mui/material';
import {
  AuditLogAction,
  AuditLogActorType,
  AuditLogFilter,
  AuditLogListDocument,
  AuditLogSort,
  FullAuditLogFragment,
  SortOrder,
} from '@wepublish/editor/api';
import { CanGetAuditLogs } from '@wepublish/permissions';
import {
  createCheckedPermissionComponent,
  DataTable,
  DateRangeFilter,
  IconButtonTooltip,
  InfoTooltip,
  ListViewContainer,
  ListViewHeader,
  PageTitle,
  Pagination,
  TableWrapper,
  useListViewState,
  useTableExportQuery,
} from '@wepublish/ui/editor';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdFilterAlt, MdPersonSearch } from 'react-icons/md';

const FilterBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  width: 100%;
`;

const SearchInput = styled(TextField)`
  max-width: 320px;
`;

const ActionSelect = styled(TextField)`
  min-width: 220px;
`;

const SessionFilterButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 4px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: inherit;
  font-family: monospace;
  font-size: 0.85em;
  cursor: pointer;

  &:hover {
    background-color: ${({ theme }) => theme.vars.palette.action.hover};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.vars.palette.primary.main};
    outline-offset: 2px;
  }
`;

const Muted = styled.span`
  color: ${({ theme }) => theme.vars.palette.text.secondary};
`;

const Truncate = styled.span`
  display: block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const actionColors: Record<
  AuditLogAction,
  'success' | 'primary' | 'error' | 'secondary'
> = {
  [AuditLogAction.Create]: 'success',
  [AuditLogAction.Update]: 'primary',
  [AuditLogAction.Delete]: 'error',
  [AuditLogAction.Other]: 'secondary',
};

/**
 * Unlike the shared `countActiveFilters`, `success: false` ("failures only")
 * is an active filter here, and the date range counts once.
 */
const countAuditLogFilters = (filter: AuditLogFilter) =>
  Object.entries(filter).filter(
    ([key, value]) =>
      key !== 'to' &&
      (key === 'from' ?
        value || filter.to
      : value !== undefined &&
        value !== null &&
        value !== '' &&
        !(Array.isArray(value) && !value.length))
  ).length;

function AuditLogList() {
  const { t } = useTranslation();

  const { filter, setFilter, sortOrder, limit, setLimit } =
    useListViewState<AuditLogFilter>('audit-log', {
      defaultSortField: 'createdAt',
      defaultLimit: 20,
    });
  const [search, setSearch] = useState(filter.search ?? '');
  const [page, setPage] = useState(1);

  // The stored filter arrives after the first render (and on reset); the
  // search box follows it, or the debounce below would wipe it again.
  const [shownSearch, setShownSearch] = useState(filter.search);
  if (filter.search !== shownSearch) {
    setShownSearch(filter.search);
    setSearch(filter.search ?? '');
  }

  const { data, loading: isLoading } = useQuery(AuditLogListDocument, {
    variables: {
      filter,
      take: limit,
      skip: (page - 1) * limit,
      sort: AuditLogSort.CreatedAt,
      order: sortOrder === 'asc' ? SortOrder.Ascending : SortOrder.Descending,
    },
    fetchPolicy: 'cache-and-network',
  });

  const auditLogs = data?.auditLogs?.nodes ?? [];

  const exportAuditLogs = useTableExportQuery(
    AuditLogListDocument,
    {
      filter,
      sort: AuditLogSort.CreatedAt,
      order: sortOrder === 'asc' ? SortOrder.Ascending : SortOrder.Descending,
    },
    data => data.auditLogs
  );

  useEffect(() => {
    if (search === (filter.search ?? '')) {
      return;
    }

    const timeout = setTimeout(() => {
      setFilter(current => ({ ...current, search: search || undefined }));
      setPage(1);
    }, 300);

    return () => clearTimeout(timeout);
  }, [search, filter.search, setFilter]);

  const totalPages = Math.ceil((data?.auditLogs?.totalCount ?? 0) / limit);
  if (totalPages > 0 && page > totalPages) {
    setPage(1);
  }

  const updateFilter = (partial: Partial<AuditLogFilter>) => {
    setFilter(current => ({ ...current, ...partial }));
    setPage(1);
  };

  const resetFilters = () => {
    setSearch('');
    setFilter({});
    setPage(1);
  };

  const describeActor = (entry: FullAuditLogFragment) => {
    if (entry.actorType === AuditLogActorType.Token) {
      const name = entry.tokenName ?? t('auditLogList.overview.unknownActor');

      // An API key acts on behalf of the person who created it; a peering
      // token has nobody behind it.
      return entry.userEmail ?
          t('auditLogList.overview.tokenActorOnBehalf', {
            name,
            user: entry.userEmail,
          })
        : t('auditLogList.overview.tokenActor', { name });
    }

    const actor = entry.userEmail ?? t('auditLogList.overview.unknownActor');

    // a person acting through an MCP client (sessions `mcp:<grant>`)
    if (entry.sessionId?.startsWith('mcp:')) {
      return t('auditLogList.overview.mcpActor', {
        actor,
        client: entry.tokenName ?? t('auditLogList.overview.unknownActor'),
      });
    }

    if (entry.impersonatedBy) {
      return t('auditLogList.overview.impersonatedActor', {
        actor,
        impersonator: entry.impersonatedBy,
      });
    }

    if (entry.coEditors.length > 0) {
      return t('auditLogList.overview.coEditedActor', {
        actor,
        coEditors: entry.coEditors.join(', '),
      });
    }

    return actor;
  };

  if (data?.auditLogs && !data.auditLogs.supported) {
    return (
      <>
        <ListViewContainer>
          <ListViewHeader>
            <PageTitle>{t('auditLogList.overview.title')}</PageTitle>
          </ListViewHeader>
        </ListViewContainer>

        <Alert severity="info">{t('auditLogList.overview.notSupported')}</Alert>
      </>
    );
  }

  return (
    <>
      <ListViewContainer>
        <ListViewHeader>
          <PageTitle>
            {t('auditLogList.overview.title')}{' '}
            <InfoTooltip text={t('auditLogList.overview.titleInfo')} />
          </PageTitle>
        </ListViewHeader>
      </ListViewContainer>

      <TableWrapper>
        <DataTable
          filters={
            <FilterBar>
              <SearchInput
                value={search}
                label={t('auditLogList.filter.searchPlaceholder')}
                onChange={event => setSearch(event.target.value)}
                slotProps={{
                  input: {
                    endAdornment: (
                      <InputAdornment position="end">
                        <MdPersonSearch />
                      </InputAdornment>
                    ),
                  },
                }}
              />

              <ActionSelect
                select
                label={t('auditLogList.filter.action')}
                value={filter.actions?.[0] ?? ''}
                onChange={event => {
                  const value = event.target.value as AuditLogAction;
                  updateFilter({ actions: value ? [value] : undefined });
                }}
                slotProps={{
                  select: { displayEmpty: true },
                  inputLabel: { shrink: true },
                }}
              >
                <MenuItem value="">
                  {t('auditLogList.filter.anyAction')}
                </MenuItem>

                {Object.values(AuditLogAction).map(action => (
                  <MenuItem
                    key={action}
                    value={action}
                  >
                    {t(`auditLogList.action.${action}`)}
                  </MenuItem>
                ))}
              </ActionSelect>

              <TextField
                value={filter.entity ?? ''}
                label={t('auditLogList.filter.entity')}
                onChange={event =>
                  updateFilter({ entity: event.target.value || undefined })
                }
                style={{ width: 160 }}
              />

              <TextField
                value={filter.sessionId ?? ''}
                label={t('auditLogList.filter.session')}
                onChange={event =>
                  updateFilter({ sessionId: event.target.value || undefined })
                }
                style={{ width: 240 }}
              />

              <DateRangeFilter
                label={t('auditLogList.filter.dateFrom')}
                value={{
                  from: filter.from ? new Date(filter.from) : null,
                  to: filter.to ? new Date(filter.to) : null,
                }}
                onChange={({ from, to }) =>
                  updateFilter({
                    from: from?.toISOString(),
                    to: to?.toISOString(),
                  })
                }
              />

              <FormControlLabel
                control={
                  <Checkbox
                    checked={filter.success === false}
                    onChange={(_event, checked) =>
                      updateFilter({ success: checked ? false : undefined })
                    }
                  />
                }
                label={t('auditLogList.filter.failuresOnly')}
              />

              <FormControlLabel
                control={
                  <Checkbox
                    checked={Boolean(filter.impersonatedOnly)}
                    onChange={(_event, checked) =>
                      updateFilter({ impersonatedOnly: checked || undefined })
                    }
                  />
                }
                label={
                  <>
                    {t('auditLogList.filter.impersonatedOnly')}{' '}
                    <InfoTooltip
                      text={t('auditLogList.filter.impersonatedOnlyInfo')}
                    />
                  </>
                }
              />
            </FilterBar>
          }
          filterCount={countAuditLogFilters(filter)}
          onResetFilters={resetFilters}
          storageKey="audit-log"
          exportRows={exportAuditLogs}
          exportTotalCount={data?.auditLogs.totalCount ?? 0}
          data={auditLogs}
          loading={isLoading}
          columns={[
            {
              id: 'createdat',
              alwaysVisible: true,
              label: t('auditLogList.overview.createdAt'),
              width: 180,
              align: 'left',
              render: ({ createdAt }) =>
                t('auditLogList.overview.createdAtDate', {
                  createdAtDate: new Date(createdAt),
                }),
              exportValue: ({ createdAt }) => new Date(createdAt),
            },
            {
              id: 'actor',
              label: t('auditLogList.overview.actor'),
              width: 240,
              align: 'left',
              render: rowData => {
                const actor = describeActor(rowData as FullAuditLogFragment);

                return <Truncate title={actor}>{actor}</Truncate>;
              },
              exportValue: rowData =>
                describeActor(rowData as FullAuditLogFragment),
            },
            {
              id: 'action',
              label: t('auditLogList.overview.action'),
              width: 110,
              align: 'left',
              render: ({ action }) => (
                <Chip
                  color={actionColors[action as AuditLogAction]}
                  label={t(`auditLogList.action.${action}`)}
                />
              ),
              exportValue: ({ action }) => t(`auditLogList.action.${action}`),
            },
            {
              id: 'mutation',
              label: (
                <>
                  {t('auditLogList.overview.mutation')}{' '}
                  <InfoTooltip text={t('auditLogList.overview.mutationInfo')} />
                </>
              ),
              width: 200,
              align: 'left',
              render: ({ mutation }) => (
                <Truncate title={mutation}>{mutation}</Truncate>
              ),
              exportValue: ({ mutation }) => mutation,
            },
            {
              id: 'record',
              label: t('auditLogList.overview.record'),
              width: 280,
              align: 'left',
              render: ({ entity, recordId }) =>
                entity ?
                  <Truncate
                    title={recordId ? `${entity} · ${recordId}` : entity}
                  >
                    {entity}
                    {recordId && (
                      <>
                        {' '}
                        <Muted>{recordId}</Muted>
                      </>
                    )}
                  </Truncate>
                : <Muted>—</Muted>,
              exportValue: ({ entity, recordId }) =>
                entity && recordId ? `${entity} · ${recordId}` : entity,
            },
            {
              id: 'session',
              label: (
                <>
                  {t('auditLogList.overview.session')}{' '}
                  <InfoTooltip text={t('auditLogList.overview.sessionInfo')} />
                </>
              ),
              width: 200,
              align: 'left',
              render: ({ sessionId }) =>
                sessionId ?
                  <IconButtonTooltip
                    caption={t('auditLogList.overview.filterBySession')}
                    describeChild
                  >
                    <SessionFilterButton
                      type="button"
                      onClick={() => updateFilter({ sessionId })}
                    >
                      {sessionId.slice(0, 8)}… <MdFilterAlt aria-hidden />
                    </SessionFilterButton>
                  </IconButtonTooltip>
                : <Muted>—</Muted>,
              exportValue: ({ sessionId }) => sessionId,
            },
            {
              id: 'status',
              label: t('auditLogList.overview.status'),
              width: 220,
              align: 'left',
              render: ({ success, errorMessage }) =>
                success ?
                  <Chip
                    color="success"
                    label={t('auditLogList.overview.succeeded')}
                  />
                : <IconButtonTooltip caption={errorMessage ?? ''}>
                    <Chip
                      color="error"
                      label={t('auditLogList.overview.failed')}
                    />
                  </IconButtonTooltip>,
              exportValue: ({ success }) => success,
            },
          ]}
        />

        <Pagination
          state={{
            page,
            limit,
            setPage,
            setLimit: limit => {
              setLimit(limit);
              setPage(1);
            },
          }}
          totalCount={data?.auditLogs.totalCount ?? 0}
        />
      </TableWrapper>
    </>
  );
}

const CheckedPermissionComponent = createCheckedPermissionComponent([
  CanGetAuditLogs.id,
])(AuditLogList);
export { CheckedPermissionComponent as AuditLogList };
