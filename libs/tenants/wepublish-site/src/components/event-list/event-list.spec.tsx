import { screen } from '@testing-library/react';
import { mockImage, renderWithProviders } from '@wepublish/mocks/website';
import { vi } from 'vitest';

import { wepublishSiteTenant } from '../../wepublish-site-tenant';
import { EventRow } from './event-list';

const renderEventRow = (
  formatRange: (start: Date, end?: Date | null) => string,
  props: Partial<Parameters<typeof EventRow>[0]> = {}
) =>
  renderWithProviders(
    <EventRow
      href="/de/event/media-makers-camp"
      image={mockImage({ title: 'Bild Media Makers Camp' })}
      title="Media Makers Camp"
      startsAt="2026-10-17T08:00:00.000Z"
      endsAt="2026-10-19T16:00:00.000Z"
      location="Ligerz, Bern"
      {...props}
    />,
    { tenant: wepublishSiteTenant, builder: { date: { formatRange } } }
  );

// The test viewport is 1024px wide: the md sizes of the design
describe('EventRow', () => {
  it('shows the date of the event from the builder', () => {
    const formatRange = vi.fn(() => 'ZEITRAUM');

    renderEventRow(formatRange);

    expect(formatRange).toHaveBeenCalledWith(
      new Date('2026-10-17T08:00:00.000Z'),
      new Date('2026-10-19T16:00:00.000Z')
    );
    expect(
      screen.getByRole('article', { name: 'Media Makers Camp' })
    ).toHaveTextContent('ZEITRAUM');
  });

  it('passes no end to the builder when the event has none', () => {
    const formatRange = vi.fn(() => 'ZEITPUNKT');

    renderEventRow(formatRange, { endsAt: null });

    expect(formatRange).toHaveBeenCalledWith(
      new Date('2026-10-17T08:00:00.000Z'),
      null
    );
    expect(screen.getByText('ZEITPUNKT')).toBeInTheDocument();
  });

  it('puts the image left of the text, both at the top', () => {
    renderEventRow(() => 'ZEITRAUM');

    const style = getComputedStyle(screen.getByRole('link'));

    expect(style.gridTemplateColumns).toBe('minmax(0, 401px) minmax(0, 1fr)');
    expect(style.alignItems).toBe('start');
  });

  it('sets the text over the whole width without an image', () => {
    renderEventRow(() => 'ZEITRAUM', { image: null });

    expect(getComputedStyle(screen.getByRole('link')).gridTemplateColumns).toBe(
      'minmax(0, 1fr)'
    );
  });
});
