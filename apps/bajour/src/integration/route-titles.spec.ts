import { Route as SlugRoute } from '../routes/$slug';
import { Route as ArticleRoute } from '../routes/a/$slug';
import { Route as ArticleByIdRoute } from '../routes/a/id/$id';
import { Route as AuthorRoute } from '../routes/author/$slug';
import { Route as PageByIdRoute } from '../routes/id/$id';
import { Route as HomeRoute } from '../routes/index';
import { Route as GiftCodesRoute } from '../routes/profile/gift-codes';
import { Route as SubscriptionRoute } from '../routes/profile/subscription/$id';

type Head = (ctx: object) => {
  meta?: Array<{ title?: string }>;
};

// The content heads also read the JSON-LD schema from the router's Apollo cache.
const headOf =
  (route: { options: { head?: unknown } }) =>
  (ctx: { match: object; loaderData?: { missing?: boolean } }) =>
    (route.options.head as Head)({ params: { slug: 'x', id: 'x' }, ...ctx });

const context = { apolloClient: { readQuery: () => null } };
const found = { status: 'success', context };
const notFound = { status: 'notFound', context };

describe.each([
  ['/', HomeRoute],
  ['/$slug', SlugRoute],
  ['/id/$id', PageByIdRoute],
  ['/a/$slug', ArticleRoute],
  ['/a/id/$id', ArticleByIdRoute],
])('%s title', (_path, route) => {
  it("is _app.tsx's default when the CMS has no content", () => {
    expect(
      headOf(route)({ match: found, loaderData: { missing: true } })
    ).toMatchObject({ meta: [{ title: 'Bajour' }] });
  });

  it('is left to the SEO component when the content exists', () => {
    expect(
      headOf(route)({ match: found, loaderData: { missing: false } }).meta ?? []
    ).toEqual([]);
  });
});

describe.each([
  ['/$slug', SlugRoute],
  ['/id/$id', PageByIdRoute],
  ['/a/$slug', ArticleRoute],
  ['/a/id/$id', ArticleByIdRoute],
  ['/author/$slug', AuthorRoute],
  ['/profile/subscription/$id', SubscriptionRoute],
])('%s 404 title', (_path, route) => {
  it("is the CMS 404 page's, as on production", () => {
    expect(headOf(route)({ match: notFound }).meta ?? []).toEqual([]);
  });
});

describe('/author/$slug title', () => {
  it("is _app.tsx's default for an author", () => {
    expect(headOf(AuthorRoute)({ match: found })).toMatchObject({
      meta: [{ title: 'Bajour' }],
    });
  });
});

describe.each([
  ['/profile/gift-codes', GiftCodesRoute],
  ['/profile/subscription/$id', SubscriptionRoute],
])('%s title', (_path, route) => {
  it("is _app.tsx's default", () => {
    expect(headOf(route)({ match: found })).toMatchObject({
      meta: [{ title: 'Bajour' }],
    });
  });
});
