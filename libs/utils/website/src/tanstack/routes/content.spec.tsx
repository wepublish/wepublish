import { homePageRoute, pageByIdRoute, pageBySlugRoute } from './content';

const loadPage = vi.fn();

vi.mock('../pages/page-page', () => ({
  loadPage: (...args: unknown[]) => loadPage(...args),
}));
vi.mock('../apollo', () => ({ mergeApolloCache: vi.fn() }));
vi.mock('@wepublish/page/website', () => ({ PageContainer: () => null }));
vi.mock('../pages/404-page', () => ({ FourOhFourPage: () => null }));

const shell = { showNavigation: false, showFooter: true };

const context = () => ({ apolloClient: {} });

/**
 * `app.tsx` decides whether to render the navigation and the footer from the
 * `shell` the deepest matched route returned. Drop it from a page route and
 * the CMS `hideHeader`/`hideFooter` flags silently stop working — no crash,
 * nothing else to notice it.
 */
describe('page route loaders', () => {
  beforeEach(() => {
    loadPage.mockReset();
    loadPage.mockResolvedValue({ apollo: undefined, notFound: false, shell });
  });

  it('returns the shell from the home page loader', async () => {
    const data = await homePageRoute().loader({ context: context() } as never);

    expect(data).toMatchObject({ shell });
  });

  it('returns the shell from the page-by-slug loader', async () => {
    const data = await pageBySlugRoute().loader({
      context: context(),
      params: { slug: 'impressum' },
    } as never);

    expect(data).toMatchObject({ shell });
  });

  it('returns the shell from the page-by-id loader', async () => {
    const data = await pageByIdRoute().loader({
      context: context(),
      params: { id: 'abc' },
    } as never);

    expect(data).toMatchObject({ shell });
  });

  it('tells the app when there is no home page, so a route head can title it', async () => {
    loadPage.mockResolvedValue({ apollo: undefined, notFound: true, shell });

    const data = await homePageRoute().loader({ context: context() } as never);

    expect(data).toMatchObject({ notFound: true });
  });

  it.each([
    ['home', () => homePageRoute().loader({ context: context() } as never)],
    [
      'page-by-slug',
      () =>
        pageBySlugRoute().loader({
          context: context(),
          params: { slug: 'impressum' },
        } as never),
    ],
    [
      'page-by-id',
      () =>
        pageByIdRoute().loader({
          context: context(),
          params: { id: 'abc' },
        } as never),
    ],
  ])(
    'tells the app when the %s loader got no page, so a route head can title it',
    async (_name, load) => {
      loadPage.mockResolvedValue({
        apollo: undefined,
        notFound: false,
        missing: true,
        shell,
      });

      expect(await load()).toMatchObject({ missing: true });
    }
  );

  it('asks for the home page by empty slug, as `pages/index.tsx` did', async () => {
    await homePageRoute().loader({ context: context() } as never);

    expect(loadPage).toHaveBeenCalledWith({ data: { slug: '' } });
  });
});
