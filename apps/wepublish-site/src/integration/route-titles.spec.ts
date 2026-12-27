import { mockPage } from '@wepublish/mocks/website';
import { PageDocument } from '@wepublish/website/api';

import { Route as SplatRoute } from '../routes/$';
import { Route as SlugRoute } from '../routes/$locale/$slug';
import { Route as FourOhFourRoute } from '../routes/$locale/404';
import { Route as ArticleRoute } from '../routes/$locale/a/$slug';
import { Route as ArticleByIdRoute } from '../routes/$locale/a/id/$id';
import { Route as TagRoute } from '../routes/$locale/a/tag/$tag';
import { Route as AuthorRoute } from '../routes/$locale/author/$slug';
import { Route as EventRoute } from '../routes/$locale/event/$id';
import { Route as PageByIdRoute } from '../routes/$locale/id/$id';
import { Route as HomeRoute } from '../routes/$locale/index';
import { Route as LocaleRoute } from '../routes/$locale/route';

type Head = (ctx: object) => {
  meta?: Array<{ title?: string }>;
  scripts?: object[];
};

const readQuery = vi.fn();

const headOf =
  (route: { options: { head?: unknown } }) =>
  (ctx: { match: object; loaderData?: { missing?: boolean } }) =>
    (route.options.head as Head)({
      params: { slug: 'x', id: 'x', tag: 'x' },
      ...ctx,
    });

const context = { apolloClient: { readQuery }, locale: 'de' };
const found = { status: 'success', context };
const notFound = { status: 'notFound', context };

beforeEach(() => {
  readQuery.mockReset();
  readQuery.mockReturnValue(null);
});

describe.each([
  ['/$locale/', HomeRoute],
  ['/$locale/$slug', SlugRoute],
  ['/$locale/id/$id', PageByIdRoute],
  ['/$locale/a/$slug', ArticleRoute],
  ['/$locale/a/id/$id', ArticleByIdRoute],
])('%s title', (_path, route) => {
  it("is _app.tsx's default when the CMS has no content", () => {
    expect(
      headOf(route)({ match: found, loaderData: { missing: true } })
    ).toMatchObject({ meta: [{ title: 'We.Publish' }] });
  });

  it('is left to the SEO component when the content exists', () => {
    expect(
      headOf(route)({ match: found, loaderData: { missing: false } }).meta ?? []
    ).toEqual([]);
  });
});

describe.each([
  ['/$', SplatRoute],
  ['/$locale', LocaleRoute],
  ['/$locale/404', FourOhFourRoute],
  ['/$locale/$slug', SlugRoute],
  ['/$locale/id/$id', PageByIdRoute],
  ['/$locale/a/$slug', ArticleRoute],
  ['/$locale/a/id/$id', ArticleByIdRoute],
  ['/$locale/a/tag/$tag', TagRoute],
  ['/$locale/author/$slug', AuthorRoute],
  ['/$locale/event/$id', EventRoute],
])('%s 404', (_path, route) => {
  it("keeps the CMS 404 page's title, as on production", () => {
    expect(headOf(route)({ match: notFound }).meta ?? []).toEqual([]);
  });

  it("puts the CMS 404 page's JSON-LD into <head>", () => {
    readQuery.mockImplementation(({ query, variables }) =>
      query === PageDocument && variables.slug === '404' ?
        { page: mockPage() }
      : null
    );

    expect(headOf(route)({ match: notFound }).scripts).toEqual([
      expect.objectContaining({ type: 'application/ld+json' }),
    ]);
  });
});

describe('/$locale/author/$slug title', () => {
  it("is _app.tsx's default for an author", () => {
    expect(headOf(AuthorRoute)({ match: found })).toMatchObject({
      meta: [{ title: 'We.Publish' }],
    });
  });
});
