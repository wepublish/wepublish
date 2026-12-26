import { ApolloClient } from '@apollo/client';
import { render } from '@testing-library/react';
import { ArticleListDocument, AuthorDocument } from '@wepublish/website/api';
import { PropsWithChildren } from 'react';

import { AuthorPage, prefetchAuthor } from './author-page';

const { replaceSearch, pagination, articleList } = vi.hoisted(() => ({
  replaceSearch: vi.fn(),
  pagination: vi.fn(),
  articleList: vi.fn(),
}));

vi.mock('../router-hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useQueryParams: () => ({ slug: 'jane', page: '2' }),
  useReplaceSearch: () => replaceSearch,
}));

vi.mock('@apollo/client/react', async importOriginal => ({
  ...(await importOriginal<object>()),
  useQuery: (document: unknown) => ({
    data:
      document === AuthorDocument ?
        { author: { id: 'author-1', name: 'Jane' } }
      : { articles: { totalCount: 24, nodes: [] } },
  }),
}));

vi.mock('@wepublish/website/builder', async importOriginal => ({
  ...(await importOriginal<object>()),
  useWebsiteBuilder: () => ({
    Head: ({ children }: PropsWithChildren) => <div>{children}</div>,
    elements: {
      H3: ({ children }: PropsWithChildren) => <h2>{children}</h2>,
      Pagination: (props: unknown) => {
        pagination(props);
        return null;
      },
    },
  }),
}));

vi.mock('@wepublish/author/website', () => ({ AuthorContainer: () => null }));

vi.mock('@wepublish/article/website', () => ({
  ArticleWrapper: ({ children }: PropsWithChildren) => <div>{children}</div>,
  ArticleListContainer: (props: unknown) => {
    articleList(props);
    return null;
  },
}));

type Captured = {
  variables: Record<string, unknown>;
  count: number;
  onChange: (event: unknown, page: number) => void;
};

const lastProps = (mock: typeof pagination) =>
  mock.mock.lastCall?.[0] as Captured;

describe('prefetchAuthor', () => {
  const prefetchedVariables = async (options: { take?: number }) => {
    const query = vi
      .fn()
      .mockImplementation(({ query }) =>
        Promise.resolve(
          query === AuthorDocument ?
            { data: { author: { id: 'author-1' } } }
          : { data: {} }
        )
      );

    const { prefetchArticles } = await prefetchAuthor(
      { query } as unknown as ApolloClient,
      { slug: 'jane', page: 2, ...options }
    );
    await prefetchArticles();

    return query.mock.calls.find(
      ([{ query }]) => query === ArticleListDocument
    )?.[0].variables;
  };

  it('prefetches the page of articles the url asks for', async () => {
    expect(await prefetchedVariables({})).toEqual(
      expect.objectContaining({ take: 10, skip: 10 })
    );
  });

  it('prefetches as many articles per page as it is given', async () => {
    expect(await prefetchedVariables({ take: 12 })).toEqual(
      expect.objectContaining({ take: 12, skip: 12 })
    );
  });
});

describe('AuthorPage', () => {
  beforeEach(() => {
    replaceSearch.mockClear();
    pagination.mockClear();
    articleList.mockClear();
  });

  it('lists and pages by the articles per page it is given', () => {
    render(<AuthorPage take={12} />);

    expect(lastProps(articleList).variables).toEqual(
      expect.objectContaining({ take: 12, skip: 12 })
    );
    expect(lastProps(pagination).count).toBe(2);
  });

  it('scrolls to the top on paging by default', () => {
    render(<AuthorPage />);

    lastProps(pagination).onChange({}, 3);

    expect(replaceSearch).toHaveBeenCalledWith(expect.any(Function), {
      resetScroll: true,
    });
  });

  it('keeps the scroll position on paging when asked to', () => {
    render(<AuthorPage resetScroll={false} />);

    lastProps(pagination).onChange({}, 3);

    expect(replaceSearch).toHaveBeenCalledWith(expect.any(Function), {
      resetScroll: false,
    });
  });
});
