import { screen, within } from '@testing-library/react';
import {
  applyTenantTranslations,
  DEFAULT_TEST_VIEWPORT_WIDTH,
  mockEvent,
  mockImage,
  renderWithProviders,
  RenderWithProvidersOptions,
  resetTranslations,
  setTestViewportWidth,
} from '@wepublish/mocks/website';
import { EventSort, SortOrder } from '@wepublish/website/api';
import { onTestFinished, vi } from 'vitest';

import { runInTimeZone, swissTime } from '../../testing/swiss-time';
import { wepublishSiteTenant } from '../../wepublish-site-tenant';
import { eventOverviewVariables, WepEventOverview } from './event-overview';

// Servers often run in UTC, the days are still those of Switzerland
runInTimeZone('UTC');

const now = swissTime('2026-10-01T12:00');

const event = (name: string, startsAt: string, endsAt?: string) =>
  mockEvent({
    name,
    startsAt: swissTime(startsAt).toISOString(),
    endsAt: endsAt ? swissTime(endsAt).toISOString() : null,
    location: 'Schöngrün, Bern',
    url: `https://wepublish.ch/event/${name}`,
    image: mockImage({ title: `Bild ${name}` }),
  });

const pastEvents = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    event(
      `Workshop ${index + 1}`,
      `2026-06-${String(index + 1).padStart(2, '0')}T17:40:00`,
      `2026-06-${String(index + 1).padStart(2, '0')}T18:00:00`
    )
  );

// As the API returns them: the coming ones from the next, the past ones from the latest
const renderOverview = ({
  upcoming = [
    event('Austausch', '2026-10-05T14:00:00', '2026-10-05T16:00:00'),
    event('Camp', '2026-10-17T00:00:00', '2026-10-19T00:00:00'),
  ],
  past = pastEvents(3).reverse(),
  pastCount = past.length,
  page,
  builder,
}: {
  upcoming?: ReturnType<typeof event>[];
  past?: ReturnType<typeof event>[];
  pastCount?: number;
  page?: number;
  builder?: RenderWithProvidersOptions['builder'];
} = {}) =>
  renderWithProviders(
    <WepEventOverview
      upcoming={upcoming}
      past={past}
      pastCount={pastCount}
      now={now}
      page={page}
      onPageChange={() => undefined}
    />,
    { tenant: wepublishSiteTenant, router: { locale: 'de' }, builder }
  );

const upcomingList = () =>
  screen.getByRole('region', { name: 'Kommende Events' });

const pastList = () =>
  screen.getByRole('region', { name: 'Vergangene Events' });

describe('event overview', () => {
  beforeAll(() => applyTenantTranslations(wepublishSiteTenant));
  afterAll(() => resetTranslations());

  it('opens with the pre-title, the title and the lead', () => {
    renderOverview();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Events' })
    ).toBeInTheDocument();
    expect(
      screen.getByText('Aus dem We.Publish Ökosystem')
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Wir organisieren regelmässig Austauschformate, Camps und Workshops für Medienschaffende und alle, die unabhängigen Journalismus mitgestalten wollen.'
      )
    ).toBeInTheDocument();
  });

  it('leaves room above the footer', () => {
    renderOverview();

    // 180px to the footer in the design, 24px of them are below the page already
    const page = upcomingList().parentElement as HTMLElement;

    expect(getComputedStyle(page).paddingBottom).toBe('96px');
  });

  it('lists the coming events first, the next one on top', () => {
    renderOverview();

    expect(
      within(upcomingList())
        .getAllByRole('article')
        .map(article => within(article).getByRole('heading').textContent)
    ).toEqual(['Austausch', 'Camp']);
  });

  it('shows image, date and place of a coming event and links it', () => {
    renderOverview();

    const camp = within(upcomingList()).getByRole('article', { name: 'Camp' });

    expect(
      within(camp).getByRole('img', { name: 'Bild Camp' })
    ).toBeInTheDocument();
    expect(within(camp).getByText('17.–19. Oktober 2026')).toBeInTheDocument();
    expect(within(camp).getByText('Schöngrün, Bern')).toBeInTheDocument();
    expect(within(camp).getByRole('link')).toHaveAttribute(
      'href',
      'https://wepublish.ch/event/Camp'
    );
  });

  it('lists an event still running only with the coming ones', () => {
    // The API finds it in both: it started before today and ends after
    const running = event(
      'Läuft',
      '2026-09-30T09:00:00',
      '2026-10-02T17:00:00'
    );

    renderOverview({ upcoming: [running], past: [running, ...pastEvents(1)] });

    expect(
      within(upcomingList()).getByRole('article', { name: 'Läuft' })
    ).toBeInTheDocument();
    expect(
      within(pastList()).queryByRole('article', { name: 'Läuft' })
    ).not.toBeInTheDocument();
  });

  it('lists the past events without image, the latest on top', () => {
    renderOverview();

    const past = within(pastList()).getAllByRole('article');

    expect(
      past.map(article => within(article).getByRole('heading').textContent)
    ).toEqual(['Workshop 3', 'Workshop 2', 'Workshop 1']);
    expect(within(pastList()).queryByRole('img')).not.toBeInTheDocument();
    expect(
      within(past[0]).getByText('Mittwoch, 3. Juni 2026, 17.40–18 Uhr')
    ).toBeInTheDocument();
  });

  it('takes the dates of the past events from the formatter of the builder', () => {
    const formatRange = vi.fn(() => 'ZEITRAUM');

    renderOverview({
      upcoming: [],
      past: pastEvents(1),
      builder: { date: { formatRange } },
    });

    expect(formatRange).toHaveBeenCalledWith(
      swissTime('2026-06-01T17:40:00'),
      swissTime('2026-06-01T18:00:00')
    );
    expect(
      within(pastList()).getByRole('article', { name: 'Workshop 1' })
    ).toHaveTextContent('ZEITRAUM');
  });

  it('pages the past events when there are more than ten', () => {
    renderOverview({
      past: pastEvents(2).reverse(),
      pastCount: 12,
      page: 2,
    });

    expect(
      within(pastList())
        .getAllByRole('article')
        .map(article => within(article).getByRole('heading').textContent)
    ).toEqual(['Workshop 2', 'Workshop 1']);
    expect(
      within(pastList()).getByRole('navigation', { name: /pagination/i })
    ).toBeInTheDocument();
  });

  it('shows no pages for up to ten past events', () => {
    renderOverview({ past: pastEvents(10), pastCount: 10 });

    expect(
      within(pastList()).queryByRole('navigation', { name: /pagination/i })
    ).not.toBeInTheDocument();
  });

  it('sets the title of the past events 60px above their list', () => {
    renderOverview();

    expect(getComputedStyle(pastList()).gap).toBe('60px');
    expect(getComputedStyle(upcomingList()).gap).toBe('60px');
  });

  it('sets the past events apart from the coming ones on wide screens', () => {
    setTestViewportWidth(1440);
    onTestFinished(() => setTestViewportWidth(DEFAULT_TEST_VIEWPORT_WIDTH));

    renderOverview();

    // 180px above the past events in the design: 120px of the page and 60px more
    expect(getComputedStyle(pastList()).marginTop).toBe('60px');
    expect(getComputedStyle(upcomingList()).marginTop).not.toBe('60px');
  });

  it('says so when no event is planned', () => {
    renderOverview({ upcoming: [] });

    expect(
      within(upcomingList()).getByText('Zurzeit sind keine Events geplant.')
    ).toBeInTheDocument();
  });

  it('leaves out the past events when there are none', () => {
    renderOverview({ past: [] });

    expect(
      screen.queryByRole('region', { name: 'Vergangene Events' })
    ).not.toBeInTheDocument();
  });
});

describe('event overview queries', () => {
  // Late in the evening in Switzerland, already the next day in UTC
  const lateEvening = swissTime('2026-10-01T23:30');
  const startOfDay = swissTime('2026-10-01T00:00').toISOString();

  it('asks for the events from the start of today on as the coming ones', () => {
    expect(eventOverviewVariables(lateEvening, 1).upcoming).toEqual({
      filter: { from: startOfDay },
      sort: EventSort.StartsAt,
      order: SortOrder.Ascending,
      take: 100,
      skip: 0,
    });
  });

  it('keeps the events of today with the coming ones, also after they started', () => {
    expect(eventOverviewVariables(swissTime('2026-10-01T00:00'), 1)).toEqual(
      eventOverviewVariables(lateEvening, 1)
    );
  });

  it('asks the API for ten past events per page, the latest first', () => {
    expect(eventOverviewVariables(lateEvening, 2).past).toEqual({
      filter: { to: startOfDay },
      sort: EventSort.StartsAt,
      order: SortOrder.Descending,
      take: 10,
      skip: 10,
    });
  });
});
