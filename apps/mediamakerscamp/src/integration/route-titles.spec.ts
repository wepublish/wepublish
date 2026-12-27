import { mockPage } from '@wepublish/mocks/website';

import { Route as SplatRoute } from '../routes/$';
import { Route as SlugRoute } from '../routes/$slug';
import { Route as ArticleRoute } from '../routes/a/$slug';
import { Route as ArticleByIdRoute } from '../routes/a/id/$id';
import { Route as ArticlesRoute } from '../routes/a/index';
import { Route as TagRoute } from '../routes/a/tag/$tag';
import { Route as AuthorRoute } from '../routes/author/$slug';
import { Route as AuthorsRoute } from '../routes/author/index';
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

type Head = (ctx: object) => {
  meta?: Array<{ title?: string }>;
  scripts?: object[];
};

const headOf = (route: { options: { head?: unknown } }) =>
  route.options.head as Head | undefined;

const ctx = ({
  status = 'success',
  missing,
  cached = null,
}: { status?: string; missing?: boolean; cached?: object | null } = {}) => ({
  match: {
    status,
    context: { apolloClient: { readQuery: vi.fn().mockReturnValue(cached) } },
  },
  params: { slug: 'x', id: 'x', tag: 'x' },
  loaderData: { missing },
});

describe.each([
  ['/', HomeRoute],
  ['/$slug', SlugRoute],
  ['/id/$id', PageByIdRoute],
  ['/mitmachen', MitmachenRoute],
  ['/a/$slug', ArticleRoute],
  ['/a/id/$id', ArticleByIdRoute],
])('%s', (_path, route) => {
  it("falls back to _app.tsx's default title when the CMS has no content", () => {
    expect(headOf(route)?.(ctx({ missing: true })).meta).toEqual([
      { title: 'Media Makers Camp' },
    ]);
  });

  it('leaves the title to the SEO component when the content exists', () => {
    expect(headOf(route)?.(ctx({ missing: false })).meta ?? []).toEqual([]);
  });

  it('leaves a 404 to the CMS 404 page ("Seite wurde nicht gefunden.")', () => {
    expect(headOf(route)?.(ctx({ status: 'notFound' })).meta ?? []).toEqual([]);
  });
});

// TagSEO, EventSEO and the CMS 404 page title these.
describe.each([
  ['/a/tag/$tag', TagRoute],
  ['/event/$id', EventRoute],
  ['/$', SplatRoute],
])('%s', (_path, route) => {
  it('leaves the title to the page', () => {
    expect(headOf(route)?.(ctx()).meta ?? []).toEqual([]);
  });
});

describe('/author/$slug', () => {
  it("carries _app.tsx's default title", () => {
    expect(headOf(AuthorRoute)?.(ctx())).toEqual({
      meta: [{ title: 'Media Makers Camp' }],
    });
  });

  it('leaves a 404 to the CMS 404 page', () => {
    expect(
      headOf(AuthorRoute)?.(ctx({ status: 'notFound' })).meta ?? []
    ).toEqual([]);
  });
});

describe.each([
  ['/a', ArticlesRoute],
  ['/author', AuthorsRoute],
  ['/event', EventsRoute],
  ['/search', SearchRoute],
  ['/login', LoginRoute],
  ['/signup', SignupRoute],
  ['/profile', ProfileRoute],
  ['/profile/gift-codes', GiftCodesRoute],
  ['/profile/subscription/$id', SubscriptionRoute],
  ['/profile/subscription/deactivated', DeactivatedRoute],
])('%s', (_path, route) => {
  it("carries _app.tsx's default title", () => {
    expect(headOf(route)?.(ctx())).toEqual({
      meta: [{ title: 'Media Makers Camp' }],
    });
  });
});

// The Head shim drops PageSEO's JSON-LD; the routes put it into <head>, next to the fallback title.
describe.each([
  ['/', HomeRoute],
  ['/$slug', SlugRoute],
  ['/mitmachen', MitmachenRoute],
])('%s', (_path, route) => {
  it('puts the JSON-LD of the CMS page into <head>', () => {
    const head = headOf(route)?.(ctx({ cached: { page: mockPage() } }));

    expect(head?.scripts).toEqual([
      expect.objectContaining({ type: 'application/ld+json' }),
    ]);
  });
});
