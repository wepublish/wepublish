import { screen } from '@testing-library/react';
import { mockEvent, renderWithProviders } from '@wepublish/mocks/website';

import { ganzgrazConfig } from '../ganzgraz-config';
import { GanzGrazEvent } from './ganzgraz-event';
import { GanzGrazEventListItem } from './ganzgraz-event-list-item';

// A browser render shows the browser's zone: UTC in tests. 00:30-02:00 in
// Graz/Zurich is 23:30-01:00 in UTC, i.e. on two days there.
const justAfterMidnightLocally = mockEvent({
  startsAt: '2026-11-27T23:30:00.000Z',
  endsAt: '2026-11-28T01:00:00.000Z',
});

describe('GanzGrazEvent', () => {
  it("shows days and times in the browser's zone", () => {
    renderWithProviders(
      <GanzGrazEvent
        data={{ __typename: 'Query', event: justAfterMidnightLocally }}
        loading={false}
        error={undefined}
      />,
      { tenant: ganzgrazConfig }
    );

    expect(screen.getByText('27. November 2026')).toBeInTheDocument();
    expect(screen.getByText('28. November 2026')).toBeInTheDocument();
    expect(screen.getByText('23:30')).toBeInTheDocument();
    expect(screen.getByText('01:00')).toBeInTheDocument();
  });
});

describe('GanzGrazEventListItem', () => {
  it("shows both days when start and end fall on different days in the browser's zone", () => {
    const { container } = renderWithProviders(
      <GanzGrazEventListItem
        {...justAfterMidnightLocally}
        url="/event/1"
      />,
      { tenant: ganzgrazConfig }
    );

    expect(
      Array.from(container.querySelectorAll('time'), time => time.textContent)
    ).toEqual(['27. November 2026', '28. November 2026']);
  });
});
