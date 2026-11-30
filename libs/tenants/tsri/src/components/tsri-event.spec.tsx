import { screen } from '@testing-library/react';
import { mockEvent, renderWithProviders } from '@wepublish/mocks/website';

import { tsriTenant } from '../tsri-tenant';
import { TsriEvent } from './tsri-event';
import { TsriEventListItem } from './tsri-event-list-item';

// A browser render shows the browser's zone: UTC in tests. 00:30-02:00 in Zurich
// is 23:30-01:00 in UTC, i.e. on two days there.
const justAfterMidnightInZurich = mockEvent({
  startsAt: '2026-11-27T23:30:00.000Z',
  endsAt: '2026-11-28T01:00:00.000Z',
});

describe('TsriEvent', () => {
  it("shows start and end in the browser's zone", () => {
    renderWithProviders(
      <TsriEvent
        data={{ __typename: 'Query', event: justAfterMidnightInZurich }}
        loading={false}
        error={undefined}
      />,
      { tenant: tsriTenant }
    );

    expect(screen.getByText('27. November 2026 | 23:30')).toBeInTheDocument();
    expect(screen.getByText('28. November 2026 | 01:00')).toBeInTheDocument();
  });
});

describe('TsriEventListItem', () => {
  it("shows both days when start and end fall on different days in the browser's zone", () => {
    const { container } = renderWithProviders(
      <TsriEventListItem
        {...justAfterMidnightInZurich}
        url="/event/1"
      />,
      { tenant: tsriTenant }
    );

    expect(
      Array.from(container.querySelectorAll('time'), time => time.textContent)
    ).toEqual(['27. November 2026', '28. November 2026']);
  });
});
