import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import {
  EventSort,
  FullEventFragment,
  SortOrder,
} from '@wepublish/website/api';
import { useWebsiteBuilder } from '@wepublish/website/builder';
import { startOfDay } from 'date-fns';
import { fromZonedTime } from 'date-fns-tz';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { inSwissTime, siteTimeZone } from '../../date-format';
import { BlockHeaderTitle } from '../block-header';
import { EventListEvents, EventRow } from '../event-list/event-list';
import { BlockSection, PageLayout, PaginationBar } from '../layout';
import { PlainList, PlainListEntry } from '../plain-list/plain-list';

export const pastEventsPerPage = 10;

// The most the API returns at once
const maxUpcomingEvents = 100;

/** Midnight of the day in Switzerland, whatever the time zone of the server */
const startOfSwissDay = (now: Date) =>
  fromZonedTime(startOfDay(inSwissTime(now)), siteTimeZone);

/**
 * What the overview asks the API for: the coming events, those of today
 * included until the day is over, and one page of the past ones (the latest
 * first). The day only changes at midnight, so the server and the browser ask
 * the same and the browser takes the answer from the page.
 */
export const eventOverviewVariables = (now: Date, page: number) => {
  const today = startOfSwissDay(now).toISOString();

  return {
    upcoming: {
      filter: { from: today },
      sort: EventSort.StartsAt,
      order: SortOrder.Ascending,
      take: maxUpcomingEvents,
      skip: 0,
    },
    past: {
      filter: { to: today },
      sort: EventSort.StartsAt,
      order: SortOrder.Descending,
      take: pastEventsPerPage,
      skip: (page - 1) * pastEventsPerPage,
    },
  };
};

// 180px above the past events in the design, more than between the other parts
export const PastEventsSection = styled(BlockSection)`
  ${({ theme }) => theme.breakpoints.up('lg')} {
    margin-top: ${({ theme }) => theme.spacing(7.5)};
  }
`;

export const NoEvents = styled('p')`
  ${({ theme }) => theme.typography.body1 as CSSObject}
  margin: 0;
`;

const endOf = ({ startsAt, endsAt }: FullEventFragment) =>
  new Date(endsAt ?? startsAt ?? 0);

const startOf = ({ startsAt }: FullEventFragment) =>
  new Date(startsAt ?? 0).getTime();

const byStart = (a: FullEventFragment, b: FullEventFragment) =>
  startOf(a) - startOf(b);

const PastEventEntry = ({ event }: { event: FullEventFragment }) => {
  const { date } = useWebsiteBuilder();

  return (
    <PlainListEntry
      href={event.url}
      title={event.name}
      details={[
        event.startsAt &&
          date.formatRange(
            new Date(event.startsAt),
            event.endsAt ? new Date(event.endsAt) : null
          ),
        event.location,
      ]}
    />
  );
};

/**
 * All events: the title of the page, the coming events with their image (the
 * next one on top, a running one included) and the past ones as a plain list
 * (the latest on top), ten per page as the API pages them.
 */
export const WepEventOverview = ({
  upcoming: upcomingEvents,
  past: pastEvents,
  pastCount,
  now = new Date(),
  page = 1,
  onPageChange,
}: {
  upcoming: FullEventFragment[];
  /** The past events of this page */
  past: FullEventFragment[];
  /** All past events, for the number of pages */
  pastCount: number;
  now?: Date;
  page?: number;
  onPageChange: (page: number) => void;
}) => {
  const { t } = useTranslation();
  const {
    blocks: { Title },
    elements: { Pagination },
  } = useWebsiteBuilder();
  const upcomingId = useId();
  const pastId = useId();

  const today = startOfSwissDay(now);
  const upcoming = [...upcomingEvents].sort(byStart);
  // One still running is also among the past ones of the API, it belongs to the coming ones
  const pastOnPage = pastEvents
    .filter(event => endOf(event) < today)
    .sort((a, b) => byStart(b, a));
  const pageCount = Math.ceil(pastCount / pastEventsPerPage);

  return (
    <PageLayout>
      <Title
        __typename="TitleBlock"
        blockStyle={null}
        preTitle={t('eventOverview.preTitle')}
        title={t('eventOverview.title')}
        lead={t('eventOverview.lead')}
      />

      <BlockSection aria-labelledby={upcomingId}>
        {/* Named for screen readers, the title of the page already says it */}
        <h2
          id={upcomingId}
          hidden
        >
          {t('eventOverview.upcoming')}
        </h2>

        {upcoming.length ?
          <EventListEvents>
            {upcoming.map(event => (
              <EventRow
                key={event.id}
                href={event.url}
                image={event.image}
                title={event.name}
                startsAt={event.startsAt}
                endsAt={event.endsAt}
                location={event.location}
              />
            ))}
          </EventListEvents>
        : <NoEvents>{t('eventOverview.noUpcoming')}</NoEvents>}
      </BlockSection>

      {pastOnPage.length > 0 && (
        <PastEventsSection aria-labelledby={pastId}>
          <BlockHeaderTitle id={pastId}>
            {t('eventOverview.past')}
          </BlockHeaderTitle>

          <PlainList>
            {pastOnPage.map(event => (
              <PastEventEntry
                key={event.id}
                event={event}
              />
            ))}
          </PlainList>

          {pageCount > 1 && (
            <PaginationBar>
              <Pagination
                page={page}
                count={pageCount}
                onChange={(_, value) => onPageChange(value)}
              />
            </PaginationBar>
          )}
        </PastEventsSection>
      )}
    </PageLayout>
  );
};
