import { renderHook } from '@testing-library/react';

import { useAsPath } from './router-hooks';

const state = vi.fn();

vi.mock('@tanstack/react-router', () => ({
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select(state()),
}));

describe('useAsPath', () => {
  it('is the shown page while the next one loads, like next/router', () => {
    state.mockReturnValue({
      location: { href: '/login' },
      resolvedLocation: { href: '/profile?tab=1' },
    });

    expect(renderHook(() => useAsPath()).result.current).toBe(
      '/profile?tab=1'
    );
  });

  it('falls back to the location before the first load resolved', () => {
    state.mockReturnValue({
      location: { href: '/a/tag/wohnen?page=2' },
      resolvedLocation: undefined,
    });

    expect(renderHook(() => useAsPath()).result.current).toBe(
      '/a/tag/wohnen?page=2'
    );
  });
});
