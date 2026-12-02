import { screen } from '@testing-library/react';
import {
  applyTenantTranslations,
  mockEvent,
  mockImage,
  renderWithProviders,
  RenderWithProvidersOptions,
  resetTranslations,
} from '@wepublish/mocks/website';
import { FullEventFragment } from '@wepublish/website/api';
import { vi } from 'vitest';

import { swissTime } from '../../testing/swiss-time';
import { wepublishSiteTenant } from '../../wepublish-site-tenant';
import { WepEvent } from './wep-event';

const event = (overrides: Partial<FullEventFragment> = {}) =>
  mockEvent({
    name: 'Wie framet KI die Informationsbeschaffung?',
    location: 'Schöngrün, Bern',
    startsAt: swissTime('2026-06-16T17:40').toISOString(),
    endsAt: swissTime('2026-06-16T18:00').toISOString(),
    image: mockImage({ title: 'Gemini und ChatGPT' }),
    description: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'KI verändert, wie sich Menschen informieren.',
            },
          ],
        },
      ],
    } as FullEventFragment['description'],
    ...overrides,
  });

const renderEvent = (
  overrides?: Partial<FullEventFragment>,
  options: RenderWithProvidersOptions = {}
) =>
  renderWithProviders(
    <WepEvent
      data={{ __typename: 'Query', event: event(overrides) }}
      loading={false}
      error={undefined}
    />,
    {
      tenant: wepublishSiteTenant,
      locale: 'de',
      router: { locale: 'de' },
      ...options,
    }
  );

describe('event page', () => {
  beforeAll(() => applyTenantTranslations(wepublishSiteTenant));
  afterAll(() => resetTranslations());

  it('opens with "Event" above the name of the event', () => {
    renderEvent();

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Wie framet KI die Informationsbeschaffung?',
      })
    ).toBeInTheDocument();
    expect(screen.getByText('Event')).toBeInTheDocument();
  });

  it('shows date and place below the name', () => {
    renderEvent();

    expect(
      screen.getByText('Dienstag, 16. Juni 2026, 17.40–18 Uhr')
    ).toBeInTheDocument();
    expect(screen.getByText('Schöngrün, Bern')).toBeInTheDocument();
  });

  it('offers no date and no calendar links for an event without dates', () => {
    const { container } = renderEvent({ startsAt: null, endsAt: null });

    expect(container.querySelector('time')).toBeNull();
    expect(
      screen.queryByText('Im Kalender speichern (.ics)')
    ).not.toBeInTheDocument();
  });

  it('writes the date in the language of the page', () => {
    renderEvent(undefined, { locale: 'fr', router: { locale: 'fr' } });

    expect(
      screen.getByText('mardi 16 juin 2026, 17h40–18h')
    ).toBeInTheDocument();
  });

  it('takes the date from the formatter of the builder', () => {
    const formatRange = vi.fn(() => 'ZEITRAUM');

    renderEvent(undefined, { builder: { date: { formatRange } } });

    expect(formatRange).toHaveBeenCalledWith(
      swissTime('2026-06-16T17:40'),
      swissTime('2026-06-16T18:00')
    );
    expect(screen.getByText('ZEITRAUM').closest('time')).toHaveAttribute(
      'dateTime',
      swissTime('2026-06-16T17:40').toISOString()
    );
  });

  it('passes no end to the formatter when the event has none', () => {
    const formatRange = vi.fn(() => 'ZEITPUNKT');

    renderEvent({ endsAt: null }, { builder: { date: { formatRange } } });

    expect(formatRange).toHaveBeenCalledWith(
      swissTime('2026-06-16T17:40'),
      null
    );
  });

  it('leaves out the place when it is not known yet', () => {
    renderEvent({ location: null });

    expect(screen.queryByText('Schöngrün, Bern')).not.toBeInTheDocument();
  });

  it('offers to save the event in a calendar', () => {
    renderEvent();

    expect(
      screen.getByRole('button', { name: 'Im Kalender speichern (.ics)' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Zu Google Kalender hinzufügen' })
    ).toHaveAttribute(
      'href',
      expect.stringContaining('https://calendar.google.com/calendar/render')
    );
  });

  it('shows both calendar controls as tertiary buttons', () => {
    renderEvent();

    const save = screen.getByRole('button', {
      name: 'Im Kalender speichern (.ics)',
    });
    const google = screen.getByRole('link', {
      name: 'Zu Google Kalender hinzufügen',
    });

    expect(save).toHaveClass('MuiButton-tertiary');
    expect(save).toHaveAttribute('type', 'button');
    expect(google).toHaveClass('MuiButton-tertiary');
    expect(google).toHaveAttribute('target', '_blank');
  });

  // The test viewport is 1024px wide: the md sizes of the design
  it('is an article with room between its parts and above the footer', () => {
    const { container } = renderEvent();
    const page = container.querySelector('article') as HTMLElement;

    expect(getComputedStyle(page).gap).toBe('120px');
    expect(getComputedStyle(page).paddingBottom).toBe('96px');
  });

  it('shows the image and the description', () => {
    renderEvent();

    expect(
      screen.getByRole('img', { name: 'Gemini und ChatGPT' })
    ).toBeInTheDocument();
    expect(
      screen.getByText('KI verändert, wie sich Menschen informieren.')
    ).toBeInTheDocument();
  });
});
