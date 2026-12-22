import { renderHook } from '@testing-library/react';
import { BuilderRouterContext } from '@wepublish/website/builder';
import { PropsWithChildren, useContext } from 'react';

import { BuilderRouterProvider, useAsPath } from './router-hooks';

const navigate = vi.fn();
const state = vi.fn();

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
  useParams: () => ({ slug: 'foo' }),
  useSearch: () => ({ page: '2' }),
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select(state()),
}));

const wrapper = ({ children }: PropsWithChildren) => (
  <BuilderRouterProvider>{children}</BuilderRouterProvider>
);

const renderRouter = () =>
  renderHook(() => useContext(BuilderRouterContext), { wrapper }).result
    .current;

describe('useAsPath', () => {
  it('is the shown page while the next one loads, like next/router', () => {
    state.mockReturnValue({
      location: { href: '/login' },
      resolvedLocation: { href: '/profile?tab=1' },
    });

    expect(renderHook(() => useAsPath()).result.current).toBe('/profile?tab=1');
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

describe('BuilderRouterProvider', () => {
  beforeEach(() => {
    navigate.mockClear();
    state.mockReturnValue({ location: { href: '/a/foo?page=2' } });
  });

  it('merges params and search into the query and exposes the path', () => {
    expect(renderRouter()).toMatchObject({
      query: { slug: 'foo', page: '2' },
      asPath: '/a/foo?page=2',
    });
  });

  it('navigates to an href by splitting it into path, search and hash', () => {
    renderRouter().navigate?.('/mitmachen?upgradeSubscriptionId=sub-1#form', {
      replace: true,
    });

    expect(navigate).toHaveBeenCalledWith({
      to: '/mitmachen',
      search: { upgradeSubscriptionId: 'sub-1' },
      hash: 'form',
      replace: true,
    });
  });

  it('pushes a plain path without search by default', () => {
    renderRouter().navigate?.('/a/foo');

    expect(navigate).toHaveBeenCalledWith({
      to: '/a/foo',
      search: {},
      replace: false,
    });
  });
});
