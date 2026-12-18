import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { ToggleButton, ToggleButtonGroup } from '@mui/material';
import { EventListContainer } from '@wepublish/event/website';
import {
  eventListSearchSchema,
  useQueryParams,
  useReplaceSearch,
} from '@wepublish/utils/website/tanstack';
import { EventListDocument } from '@wepublish/website/api';
import { useWebsiteBuilder } from '@wepublish/website/builder';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { MdClose } from 'react-icons/md';

import {
  ActiveEventFilter,
  DATE_RANGES,
  DateRange,
  detectActiveEventFilter,
  EVENT_LIST_TAKE,
  eventListVariables,
  getDateBounds,
} from './event-list-filter';

const Filter = styled('div')`
  margin-top: ${({ theme }) => theme.spacing(6)};
`;

const TsriEventList = styled(EventListContainer)`
  justify-items: stretch;
  margin-top: ${({ theme }) => theme.spacing(-2)};
  background: linear-gradient(
    to bottom,
    ${({ theme }) => theme.palette.primary.dark} 0px,
    color-mix(
        in srgb,
        ${({ theme }) => theme.palette.common.white} 60%,
        ${({ theme }) => theme.palette.primary.dark}
      )
      800px
  );
  border-radius: 1rem;
  padding: 2cqw;

  ${({ theme }) => theme.breakpoints.up('md')} {
    border-radius: 1cqw;
    padding: 1.5cqw;
  }
`;

const FilterGroup = styled(ToggleButtonGroup)`
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing(1)};

  && .MuiToggleButtonGroup-grouped {
    margin: 0;
    padding: ${({ theme }) => theme.spacing(0.75, 2)};
    border-radius: 999px;
    border: 1px solid ${({ theme }) => theme.palette.common.black};
    color: ${({ theme }) => theme.palette.common.black};
    font-weight: 700;
    text-transform: none;

    &:hover {
      background-color: ${({ theme }) => theme.palette.primary.light};
      border-color: ${({ theme }) => theme.palette.primary.light};
    }

    &.Mui-selected {
      background-color: ${({ theme }) => theme.palette.common.black};
      color: ${({ theme }) => theme.palette.common.white};

      &:hover {
        background-color: ${({ theme }) => theme.palette.primary.light};
        border-color: ${({ theme }) => theme.palette.primary.light};
        color: ${({ theme }) => theme.palette.common.black};
      }
    }

    &.Mui-disabled {
      border: 1px solid ${({ theme }) => theme.palette.common.black};
      background-color: ${({ theme }) => theme.palette.common.black};
      color: ${({ theme }) => theme.palette.common.white};
      font-weight: 800;

      & svg {
        font-size: 1.25em;
      }
    }
  }
`;

const EmptyMessage = styled('p')`
  text-align: left;
  margin: ${({ theme }) => theme.spacing(4, 0, 4, 2)};
  color: ${({ theme }) => theme.palette.text.secondary};
`;

function useDateRangeLabels(): Record<DateRange, string> {
  const { t } = useTranslation();

  return useMemo(
    () => ({
      today: t('event.filter.today'),
      tomorrow: t('event.filter.tomorrow'),
      next7: t('event.filter.next7'),
      next30: t('event.filter.next30'),
    }),
    [t]
  );
}

function useEmptyMessages(): Record<
  Exclude<ActiveEventFilter, null> | 'custom',
  string
> {
  const { t } = useTranslation();

  return useMemo(
    () => ({
      today: t('event.empty.today'),
      tomorrow: t('event.empty.tomorrow'),
      next7: t('event.empty.next7'),
      next30: t('event.empty.next30'),
      upcoming: t('event.empty.upcoming'),
      all: t('event.empty.all'),
      custom: t('event.empty.custom'),
    }),
    [t]
  );
}

export function TsriEventListPage() {
  const replaceSearch = useReplaceSearch();
  const { t } = useTranslation();
  const dateRangeLabels = useDateRangeLabels();
  const emptyMessages = useEmptyMessages();
  const { page, from, to, upcomingOnly } =
    eventListSearchSchema.parse(useQueryParams());

  const active = useMemo(
    () => detectActiveEventFilter({ from, to, upcomingOnly }),
    [from, to, upcomingOnly]
  );

  const {
    Head,
    elements: { Pagination },
  } = useWebsiteBuilder();

  const variables = useMemo(
    () => eventListVariables({ page, from, to, upcomingOnly }),
    [page, from, to, upcomingOnly]
  );

  const { data } = useQuery(EventListDocument, {
    fetchPolicy: 'cache-only',
    variables,
  });

  const totalCount = data?.events?.totalCount ?? 0;
  const pageCount =
    totalCount > EVENT_LIST_TAKE ? Math.ceil(totalCount / EVENT_LIST_TAKE) : 1;

  return (
    <>
      <Filter>
        <FilterGroup
          value={active}
          exclusive
          onChange={(_, value: ActiveEventFilter) => {
            if (value === null) {
              return;
            }

            replaceSearch(
              ({
                page: _page,
                from: _from,
                to: _to,
                upcomingOnly: _upcomingOnly,
                ...rest
              }) => {
                if (value === 'all') {
                  return { ...rest, upcomingOnly: false };
                }

                if (value !== 'upcoming') {
                  return { ...rest, ...getDateBounds(value) };
                }

                return rest;
              }
            );
          }}
        >
          {DATE_RANGES.map(range => (
            <ToggleButton
              key={range}
              value={range}
            >
              {dateRangeLabels[range]}
            </ToggleButton>
          ))}
          <ToggleButton value="upcoming">
            {t('event.filter.upcoming')}
          </ToggleButton>
          <ToggleButton
            value="all"
            aria-label={t('event.filter.reset')}
            disabled={active === 'all'}
          >
            <MdClose />
          </ToggleButton>
        </FilterGroup>
      </Filter>

      {data?.events && data.events.totalCount === 0 ?
        <EmptyMessage>{emptyMessages[active ?? 'custom']}</EmptyMessage>
      : <TsriEventList variables={variables} />}

      {pageCount > 1 && (
        <>
          <Head>
            <link
              rel="canonical"
              key="canonical"
              href="/event"
            />
          </Head>

          <Pagination
            page={page ?? 1}
            count={pageCount}
            onChange={(_, value) =>
              replaceSearch(previous => ({ ...previous, page: value }))
            }
          />
        </>
      )}
    </>
  );
}
