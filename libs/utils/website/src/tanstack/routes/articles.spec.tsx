import { articleByIdRoute, articleBySlugRoute, tagRoute } from './articles';

const loadArticle = vi.fn();
const loadTag = vi.fn();

vi.mock('../pages/article-page', () => ({
  loadArticle: (...args: unknown[]) => loadArticle(...args),
  ArticlePage: () => null,
}));
vi.mock('../pages/tag-page', () => ({
  DEFAULT_TAG_TAKE: 25,
  loadTag: (...args: unknown[]) => loadTag(...args),
  TagPage: () => null,
}));
vi.mock('../apollo', () => ({ mergeApolloCache: vi.fn() }));
vi.mock('../pages/404-page', () => ({ FourOhFourPage: () => null }));

const context = () => ({ apolloClient: {} });

describe.each([
  ['slug', articleBySlugRoute, { slug: 'some-article' }],
  ['id', articleByIdRoute, { id: 'abc' }],
])('article-by-%s loader', (_by, route, params) => {
  it('tells the app when there is no article, so a route head can title the page', async () => {
    loadArticle.mockResolvedValue({
      apollo: undefined,
      notFound: false,
      missing: true,
    });

    expect(
      await route().loader({ context: context(), params } as never)
    ).toEqual({ missing: true });
  });

  it('leaves the title to ArticleSEO when the article exists', async () => {
    loadArticle.mockResolvedValue({
      apollo: undefined,
      notFound: false,
      missing: false,
    });

    expect(
      await route().loader({ context: context(), params } as never)
    ).toEqual({ missing: false });
  });
});

describe('tag loader', () => {
  it('loads the page of articles the url asks for', async () => {
    loadTag.mockResolvedValue({ apollo: undefined, found: true });
    const route = tagRoute();

    const deps = route.loaderDeps({ search: { page: 2 } });
    await route.loader({
      context: context(),
      params: { tag: 'wohnen' },
      deps,
    } as never);

    expect(loadTag).toHaveBeenCalledWith({
      data: { tag: 'wohnen', page: 2, take: 25 },
    });
  });

  it('loads the page size the tenant asks for', async () => {
    loadTag.mockResolvedValue({ apollo: undefined, found: true });
    const route = tagRoute({ take: 50 });

    await route.loader({
      context: context(),
      params: { tag: 'wohnen' },
      deps: route.loaderDeps({ search: {} }),
    } as never);

    expect(loadTag).toHaveBeenCalledWith({
      data: { tag: 'wohnen', page: undefined, take: 50 },
    });
  });
});
