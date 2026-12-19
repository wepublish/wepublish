import { authorRoute } from './authors';

const loadAuthor = vi.fn();

vi.mock('../pages/author-page', () => ({
  loadAuthor: (...args: unknown[]) => loadAuthor(...args),
  AuthorPage: () => null,
  DEFAULT_AUTHOR_TAKE: 10,
}));
vi.mock('../apollo', () => ({ mergeApolloCache: vi.fn() }));
vi.mock('../pages/404-page', () => ({ FourOhFourPage: () => null }));

describe('author loader', () => {
  it('loads the page of articles the url asks for', async () => {
    loadAuthor.mockResolvedValue({ apollo: undefined, notFound: false });
    const route = authorRoute();

    const deps = route.loaderDeps({ search: { page: 3 } });
    await route.loader({
      context: { apolloClient: {} },
      params: { slug: 'jane' },
      deps,
    } as never);

    expect(loadAuthor).toHaveBeenCalledWith({
      data: { slug: 'jane', page: 3, take: 10 },
    });
  });

  it('loads as many articles per page as the route is given', async () => {
    loadAuthor.mockResolvedValue({ apollo: undefined, notFound: false });
    const route = authorRoute({ take: 12 });

    await route.loader({
      context: { apolloClient: {} },
      params: { slug: 'jane' },
      deps: route.loaderDeps({ search: { page: 2 } }),
    } as never);

    expect(loadAuthor).toHaveBeenCalledWith({
      data: { slug: 'jane', page: 2, take: 12 },
    });
  });
});
