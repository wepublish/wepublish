import { renderHook } from '@testing-library/react';
import { useRouter } from 'next/router';

import { usePageParam } from './use-page-param';

vi.mock('next/router', () => ({ useRouter: vi.fn() }));

const replace = vi.fn();

const withQuery = (query: Record<string, string | string[]>) =>
  vi.mocked(useRouter).mockReturnValue({
    query,
    replace,
  } as unknown as ReturnType<typeof useRouter>);

const pageOf = (query: Record<string, string | string[]>) => {
  withQuery(query);

  return renderHook(() => usePageParam()).result.current.page;
};

describe('usePageParam', () => {
  beforeEach(() => replace.mockReset());

  it('reads the page from the address', () => {
    expect(pageOf({ page: '2' })).toBe(2);
  });

  it('starts on the first page without a page in the address', () => {
    expect(pageOf({})).toBe(1);
  });

  it.each([['0'], ['-3'], ['abc'], ['1.5']])(
    'falls back to the first page for the page "%s"',
    page => {
      expect(pageOf({ page })).toBe(1);
    }
  );

  it('changes the page in the address without loading the page again', () => {
    withQuery({ slug: 'ramona', page: '1' });

    renderHook(() => usePageParam()).result.current.setPage(3);

    expect(replace).toHaveBeenCalledWith(
      { query: { slug: 'ramona', page: 3 } },
      undefined,
      { shallow: true, scroll: true }
    );
  });
});
