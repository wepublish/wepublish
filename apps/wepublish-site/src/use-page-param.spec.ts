import { useNavigate, useSearch } from '@tanstack/react-router';
import { renderHook } from '@testing-library/react';

import { pageFromSearch, usePageParam } from './use-page-param';

vi.mock('@tanstack/react-router', async importOriginal => ({
  ...(await importOriginal<object>()),
  useSearch: vi.fn(),
  useNavigate: vi.fn(),
}));

const navigate = vi.fn();

const withSearch = (search: Record<string, unknown>) => {
  vi.mocked(useSearch).mockReturnValue(search as never);
  vi.mocked(useNavigate).mockReturnValue(navigate as never);
};

const pageOf = (search: Record<string, unknown>) => {
  withSearch(search);

  return renderHook(() => usePageParam()).result.current.page;
};

describe('usePageParam', () => {
  beforeEach(() => navigate.mockReset());

  it('reads the page from the address', () => {
    expect(pageOf({ page: 2 })).toBe(2);
    expect(pageOf({ page: '2' })).toBe(2);
  });

  it('starts on the first page without a page in the address', () => {
    expect(pageOf({})).toBe(1);
  });

  it.each([['0'], ['-3'], ['abc'], ['1.5'], [1.5]])(
    'falls back to the first page for the page "%s"',
    page => {
      expect(pageOf({ page })).toBe(1);
      expect(pageFromSearch({ page })).toBe(1);
    }
  );

  it('changes the page in the address without loading the document again', () => {
    withSearch({ page: 1 });

    renderHook(() => usePageParam()).result.current.setPage(3);

    expect(navigate).toHaveBeenCalledWith(
      expect.objectContaining({ to: '.', replace: true, resetScroll: true })
    );

    const [{ search }] = navigate.mock.calls[0];

    expect(search({ q: 'velo', page: 1 })).toEqual({ q: 'velo', page: 3 });
  });
});
