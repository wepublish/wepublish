import { isNotFound } from '@tanstack/react-router';
import { mockPage } from '@wepublish/mocks/website';
import { hauptstadtTenant } from '@wepublish/tenant/hauptstadt';
import { PageDocument } from '@wepublish/website/api';

import { Route as Splat } from '../routes/$';
import { Route as PageBySlug } from '../routes/$slug';
import { Route as FourOhFour } from '../routes/404';
import { Route as ArticleBySlug } from '../routes/a/$slug';
import { Route as ArticleById } from '../routes/a/id/$id';
import { Route as Tag } from '../routes/a/tag/$tag';
import { Route as Archived } from '../routes/archive/$slug';
import { Route as Author } from '../routes/author/$slug';
import { Route as ConfirmEmail } from '../routes/confirm-email';
import { Route as Event } from '../routes/event/$id';
import { Route as PageById } from '../routes/id/$id';
import { Route as GiftCodes } from '../routes/profile/gift-codes';
import { Route as Subscription } from '../routes/profile/subscription/$id';
import { Route as Deactivated } from '../routes/profile/subscription/deactivated';

type Head = (ctx?: object) => { meta?: object[]; scripts?: object[] };
type Loader = (ctx: object) => Promise<unknown>;

// Next's _app title covered every page without an SEO component; the TanStack shell sets none.
describe('routes without an SEO component', () => {
  it.each([
    ['/profile/gift-codes', GiftCodes],
    ['/profile/subscription/deactivated', Deactivated],
    ['/confirm-email', ConfirmEmail],
  ])('%s has the site title', (_path, route) => {
    const head = (route.options as { head?: Head }).head?.();

    expect(head?.meta).toContainEqual({
      title: hauptstadtTenant.builder.meta?.siteTitle,
    });
  });
});

const notFoundContext = () => {
  const readQuery = vi.fn(
    ({
      query,
      variables,
    }: {
      query: unknown;
      variables?: { slug?: string };
    }) =>
      query === PageDocument && variables?.slug === '404' ?
        { page: mockPage() }
      : null
  );

  return {
    readQuery,
    ctx: {
      match: { status: 'notFound', context: { apolloClient: { readQuery } } },
      params: { slug: 'nope', id: 'nope', tag: 'nope' },
    },
  };
};

describe.each([
  ['/author/$slug', Author],
  ['/profile/subscription/$id', Subscription],
])('%s', (_path, route) => {
  const head = (route.options as { head?: Head }).head;

  it('has the site title', () => {
    expect(head?.({ match: { status: 'success' } })?.meta).toContainEqual({
      title: hauptstadtTenant.builder.meta?.siteTitle,
    });
  });

  it('leaves a 404 the CMS 404 page title', () => {
    expect(head?.(notFoundContext().ctx)?.meta).toBeUndefined();
  });
});

// A 404 renders the CMS 404 page, whose PageSEO JSON-LD next/head put into <head>.
describe.each([
  ['/$', Splat],
  ['/404', FourOhFour],
  ['/$slug', PageBySlug],
  ['/id/$id', PageById],
  ['/a/$slug', ArticleBySlug],
  ['/a/id/$id', ArticleById],
  ['/archive/$slug', Archived],
  ['/a/tag/$tag', Tag],
  ['/author/$slug', Author],
  ['/event/$id', Event],
  ['/profile/subscription/$id', Subscription],
])('%s, not found', (_path, route) => {
  it('puts the JSON-LD of the CMS 404 page into <head>', () => {
    const { ctx, readQuery } = notFoundContext();

    expect((route.options as { head?: Head }).head?.(ctx)?.scripts).toEqual([
      expect.objectContaining({ type: 'application/ld+json' }),
    ]);
    expect(readQuery).toHaveBeenCalledWith({
      query: PageDocument,
      variables: { slug: '404' },
    });
  });
});

// Next answered /404 with its 404 page; `$slug` would serve the CMS page with a 200.
describe('/404', () => {
  it('answers not found', async () => {
    const loader = (FourOhFour.options as { loader: Loader }).loader;

    await expect(
      loader({ context: { apolloClient: { query: vi.fn() } } })
    ).rejects.toSatisfy(isNotFound);
  });
});
