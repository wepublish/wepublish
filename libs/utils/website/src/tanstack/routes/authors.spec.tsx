import { authorRoute } from './authors';

const loadAuthor = vi.fn();

vi.mock('../pages/author-page', () => ({
  loadAuthor: (...args: unknown[]) => loadAuthor(...args),
  AuthorPage: () => null,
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
      data: { slug: 'jane', page: 3 },
    });
  });
});
