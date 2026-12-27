import {
  mockArticle,
  mockEvent,
  mockPage,
  mockTag,
} from '@wepublish/mocks/website';

import { Route as SplatRoute } from '../routes/$';
import { Route as SlugRoute } from '../routes/$slug';
import { Route as FourOhFourRoute } from '../routes/404';
import { Route as ArticleRoute } from '../routes/a/$slug';
import { Route as ArticleByIdRoute } from '../routes/a/id/$id';
import { Route as ArticlesRoute } from '../routes/a/index';
import { Route as TagRoute } from '../routes/a/tag/$tag';
import { Route as AuthorRoute } from '../routes/author/$slug';
import { Route as AuthorsRoute } from '../routes/author/index';
import { Route as ConfirmEmailRoute } from '../routes/confirm-email';
import { Route as EventRoute } from '../routes/event/$id';
import { Route as EventsRoute } from '../routes/event/index';
import { Route as PageByIdRoute } from '../routes/id/$id';
import { Route as HomeRoute } from '../routes/index';
import { Route as LoginRoute } from '../routes/login';
import { Route as MitmachenRoute } from '../routes/mitmachen';
import { Route as GiftCodesRoute } from '../routes/profile/gift-codes';
import { Route as ProfileRoute } from '../routes/profile/index';
import { Route as SubscriptionRoute } from '../routes/profile/subscription/$id';
import { Route as DeactivatedRoute } from '../routes/profile/subscription/deactivated';
import { Route as SearchRoute } from '../routes/search';
import { Route as SignupRoute } from '../routes/signup';

type Head = (ctx: {
  match: { status: string; context?: object };
  loaderData?: { missing?: boolean };
  params?: object;
}) => {
  meta?: Array<{ title?: string }>;
  scripts?: object[];
};

const readQuery = vi.fn().mockReturnValue(null);
const context = { apolloClient: { readQuery } };

const headOf =
  (route: { options: { head?: unknown } }): Head =>
  ctx =>
    (route.options.head as Head)({
      params: { slug: 'x', id: 'x', tag: 'x' },
      ...ctx,
    });

const found = { status: 'success', context };
const notFound = { status: 'notFound', context };

describe.each([
  ['/', HomeRoute],
  ['/$slug', SlugRoute],
  ['/id/$id', PageByIdRoute],
  ['/mitmachen', MitmachenRoute],
  ['/a/$slug', ArticleRoute],
  ['/a/id/$id', ArticleByIdRoute],
])('%s title', (_path, route) => {
  it('falls back to the site title when the CMS has no content', () => {
    expect(
      headOf(route)({ match: found, loaderData: { missing: true } })
    ).toMatchObject({
      meta: [{ title: 'Neue Wege' }],
    });
  });

  it('leaves the title to the SEO component when the content exists', () => {
    expect(
      headOf(route)({ match: found, loaderData: { missing: false } }).meta ?? []
    ).toEqual([]);
  });
});

// Every CMS has the hidden `404` page (migration add_hidden_404_page); next/head kept its PageSEO title over _app.tsx's.
describe.each([
  ['/$', SplatRoute],
  ['/404', FourOhFourRoute],
  ['/$slug', SlugRoute],
  ['/id/$id', PageByIdRoute],
  ['/a/$slug', ArticleRoute],
  ['/a/id/$id', ArticleByIdRoute],
  ['/a/tag/$tag', TagRoute],
  ['/event/$id', EventRoute],
  ['/author/$slug', AuthorRoute],
  ['/profile/subscription/$id', SubscriptionRoute],
])('%s 404 head', (_path, route) => {
  afterEach(() => readQuery.mockReturnValue(null));

  it("leaves the title to the CMS 404 page's PageSEO", () => {
    expect(headOf(route)({ match: notFound }).meta ?? []).toEqual([]);
  });

  it("carries the CMS 404 page's JSON-LD, which the Head shim drops", () => {
    readQuery.mockReturnValue({ page: mockPage() });

    expect(headOf(route)({ match: notFound }).scripts).toEqual([
      expect.objectContaining({ type: 'application/ld+json' }),
    ]);
  });
});

describe.each([
  ['/a/tag/$tag', TagRoute],
  ['/event/$id', EventRoute],
])('%s title', (_path, route) => {
  it('is left to TagSEO/EventSEO when the content exists', () => {
    expect(headOf(route)({ match: found }).meta ?? []).toEqual([]);
  });
});

describe.each([
  ['/login', LoginRoute],
  ['/confirm-email', ConfirmEmailRoute],
  ['/profile/gift-codes', GiftCodesRoute],
  ['/profile/subscription/$id', SubscriptionRoute],
  ['/profile/subscription/deactivated', DeactivatedRoute],
  ['/a', ArticlesRoute],
  ['/author', AuthorsRoute],
  ['/author/$slug', AuthorRoute],
  ['/event', EventsRoute],
  ['/search', SearchRoute],
])('%s title', (_path, route) => {
  it("is _app.tsx's default", () => {
    expect(headOf(route)({ match: found })).toMatchObject({
      meta: [{ title: 'Neue Wege' }],
    });
  });
});

// Production (abos.neuewege.ch, nw-rebased-deploy) titles these two; master's Next pages never did.
describe.each([
  ['/signup', SignupRoute, 'Registrieren | Neue Wege'],
  ['/profile', ProfileRoute, 'Profil | Neue Wege'],
])('%s title', (_path, route, title) => {
  it(`is "${title}"`, () => {
    expect(headOf(route)({ match: found })).toMatchObject({
      meta: [{ title }],
    });
  });
});

// The Head shim drops the SEO components' JSON-LD; the route's head() puts it into <head>, next to the fallback title.
describe.each([
  ['/', HomeRoute, { page: mockPage() }],
  ['/$slug', SlugRoute, { page: mockPage() }],
  ['/id/$id', PageByIdRoute, { page: mockPage() }],
  ['/mitmachen', MitmachenRoute, { page: mockPage() }],
  ['/a/$slug', ArticleRoute, { article: mockArticle() }],
  ['/a/id/$id', ArticleByIdRoute, { article: mockArticle() }],
  ['/a/tag/$tag', TagRoute, { tag: mockTag() }],
  ['/event/$id', EventRoute, { event: mockEvent() }],
])('%s JSON-LD', (_path, route, cached) => {
  afterEach(() => readQuery.mockReturnValue(null));

  it('is in <head> when the content exists', () => {
    readQuery.mockReturnValue(cached);

    const head = headOf(route)({
      match: found,
      loaderData: { missing: false },
    });

    expect(head.scripts).toEqual([
      expect.objectContaining({ type: 'application/ld+json' }),
    ]);
    expect(head.meta ?? []).toEqual([]);
  });
});
