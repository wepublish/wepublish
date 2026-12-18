import { render } from '@testing-library/react';

import { useIsFirstRoute, withTrackFirstRoute } from './use-is-first-route';

let current = { pathname: '/a/foo', searchStr: '' };

vi.mock('@tanstack/react-router', async importOriginal => ({
  ...(await importOriginal<object>()),
  useRouterState: ({
    select,
  }: {
    select: (state: { location: typeof current }) => unknown;
  }) => select({ location: current }),
}));

// A changing prop stands in for the router store subscription the mock drops.
const Tracked = withTrackFirstRoute((_: { render: number }) => null);

describe('withTrackFirstRoute', () => {
  beforeEach(() => {
    sessionStorage.clear();
    current = { pathname: '/a/foo', searchStr: '' };
  });

  it('keeps the entry page the first route', () => {
    const { rerender } = render(<Tracked render={1} />);
    rerender(<Tracked render={2} />);

    expect(useIsFirstRoute()).toBe(true);
  });

  it('ends the first route with the first navigation', () => {
    const { rerender } = render(<Tracked render={1} />);

    current = { pathname: '/mitmachen', searchStr: '' };
    rerender(<Tracked render={2} />);

    expect(useIsFirstRoute()).toBe(false);
  });

  it('counts a search-only replace as a navigation, as next/router did', () => {
    current = { pathname: '/a/foo', searchStr: '?articleId=1' };
    const { rerender } = render(<Tracked render={1} />);

    current = { pathname: '/a/foo', searchStr: '' };
    rerender(<Tracked render={2} />);

    expect(useIsFirstRoute()).toBe(false);
  });
});
