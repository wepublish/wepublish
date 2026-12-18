import { mockPage } from '@wepublish/mocks/website';
import { tsriTenant } from '@wepublish/tenant/tsri';
import { PageDocument } from '@wepublish/website/api';

import { Route as Splat } from '../routes/$';
import { Route as PageBySlug } from '../routes/$slug';
import { Route as FourOhFour } from '../routes/404';
import { Route as ArticleBySlug } from '../routes/a/$slug';
import { Route as ArticleById } from '../routes/a/id/$id';
import { Route as Tag } from '../routes/a/tag/$tag';
import { Route as Author } from '../routes/author/$slug';
import { Route as Event } from '../routes/event/$id';
import { Route as PageById } from '../routes/id/$id';
import { Route as GiftCodes } from '../routes/profile/gift-codes';
import { Route as Subscription } from '../routes/profile/subscription/$id';

type Head = (
  ctx: object
) => { meta?: object[]; scripts?: object[] } | undefined;

const headOf = (route: { options: unknown }) =>
  (route.options as { head?: Head }).head;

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
      loaderData: undefined,
    },
  };
};

// Next's _app.tsx gave every page without an SEO component the site title.
describe('/profile/gift-codes', () => {
  it('has the site title', () => {
    expect(headOf(GiftCodes)?.({})?.meta).toEqual([
      { title: tsriTenant.builder.meta?.siteTitle },
    ]);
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
  ['/a/tag/$tag', Tag],
  ['/author/$slug', Author],
  ['/event/$id', Event],
  ['/profile/subscription/$id', Subscription],
])('%s, not found', (_path, route) => {
  it('puts the JSON-LD of the CMS 404 page into <head>', () => {
    const { ctx, readQuery } = notFoundContext();

    expect(headOf(route)?.(ctx)?.scripts).toEqual([
      expect.objectContaining({ type: 'application/ld+json' }),
    ]);
    expect(readQuery).toHaveBeenCalledWith({
      query: PageDocument,
      variables: { slug: '404' },
    });
  });
});

describe.each([
  ['/author/$slug', Author],
  ['/profile/subscription/$id', Subscription],
])('%s, not found', (_path, route) => {
  it('leaves the title to the CMS 404 page', () => {
    expect(headOf(route)?.(notFoundContext().ctx)?.meta).toBeUndefined();
  });
});
