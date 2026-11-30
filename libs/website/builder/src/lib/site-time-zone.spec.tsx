import { act } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';

import { isSameDayInTimeZone } from './site-time-zone';
import {
  useWebsiteBuilder,
  WebsiteBuilderProvider,
} from './website-builder.context';

const startsAt = new Date('2026-11-28T18:00:00.000Z'); // 19:00 in Zurich

const EventTime = () => {
  const { date } = useWebsiteBuilder();

  return <time>{date.format(startsAt)}</time>;
};

const page = (
  <WebsiteBuilderProvider
    date={{
      format: (date, _includeTime, timeZone) =>
        date.toLocaleTimeString('de-CH', {
          hour: '2-digit',
          minute: '2-digit',
          timeZone,
        }),
    }}
  >
    <EventTime />
  </WebsiteBuilderProvider>
);

describe('date formatting time zone', () => {
  // Tests run with TZ=UTC: that is the "browser" zone here.
  it('renders Zurich time on the server, then the browser zone, without a hydration mismatch', async () => {
    const html = renderToString(page);
    expect(html).toContain('19:00');

    const container = document.createElement('div');
    container.innerHTML = html;
    const onRecoverableError = vi.fn();

    await act(async () => {
      hydrateRoot(container, page, { onRecoverableError });
    });

    expect(container.textContent).toBe('18:00');
    expect(onRecoverableError).not.toHaveBeenCalled();
  });
});

describe('isSameDayInTimeZone', () => {
  it('compares calendar days in the given zone', () => {
    const a = new Date('2026-11-27T23:30:00.000Z');
    const b = new Date('2026-11-28T01:00:00.000Z');

    expect(isSameDayInTimeZone(a, b, 'Europe/Zurich')).toBe(true);
    expect(isSameDayInTimeZone(a, b, 'UTC')).toBe(false);
  });
});
