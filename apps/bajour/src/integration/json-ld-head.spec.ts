import { mockArticle, mockPage } from '@wepublish/mocks/website';
import { ArticleDocument, PageDocument } from '@wepublish/website/api';

import { Route as NotFoundSplat } from '../routes/$';
import { Route as PageBySlug } from '../routes/$slug';
import { Route as FourOhFour } from '../routes/404';
import { Route as ArticleBySlug } from '../routes/a/$slug';
import { Route as ArticleById } from '../routes/a/id/$id';
import { Route as Tag } from '../routes/a/tag/$tag';
import { Route as Author } from '../routes/author/$slug';
import { Route as Event } from '../routes/event/$id';
import { Route as PageById } from '../routes/id/$id';
import { Route as Home } from '../routes/index';
import { Route as Subscription } from '../routes/profile/subscription/$id';
import { HOME_SLUG } from './load-home';

type Head = (ctx: object) => { scripts?: object[] };

const headWith = (
  route: { options: object },
  cached: object,
  ctx = {},
  status = 'success'
) => {
  const readQuery = vi.fn().mockReturnValue(cached);
  const head = (route.options as { head?: Head }).head?.({
    match: { status, context: { apolloClient: { readQuery } } },
    ...ctx,
  });

  return { readQuery, head };
};

const jsonLd = [expect.objectContaining({ type: 'application/ld+json' })];

// The Head shim drops the SEO components' JSON-LD; a route with its own loader has to put it into <head>.
describe('JSON-LD in <head>', () => {
  it.each([
    ['/a/$slug', ArticleBySlug, { slug: 'some-article' }],
    ['/a/id/$id', ArticleById, { id: 'a1' }],
  ])('%s reads the article the loader fetched', (_path, route, params) => {
    const { readQuery, head } = headWith(
      route,
      { article: mockArticle() },
      { params }
    );

    expect(head?.scripts).toEqual(jsonLd);
    expect(readQuery).toHaveBeenCalledWith({
      query: ArticleDocument,
      variables: params,
    });
  });

  it('/ reads the home page the loader fetched', () => {
    const { readQuery, head } = headWith(Home, { page: mockPage() });

    expect(head?.scripts).toEqual(jsonLd);
    expect(readQuery).toHaveBeenCalledWith({
      query: PageDocument,
      variables: { slug: HOME_SLUG },
    });
  });

  it.each([
    ['/$', NotFoundSplat],
    ['/404', FourOhFour],
    ['/$slug', PageBySlug],
    ['/id/$id', PageById],
    ['/a/$slug', ArticleBySlug],
    ['/a/id/$id', ArticleById],
    ['/a/tag/$tag', Tag],
    ['/event/$id', Event],
    ['/author/$slug', Author],
    ['/profile/subscription/$id', Subscription],
  ])('%s 404 carries the CMS 404 page, as next/head did', (_path, route) => {
    const { readQuery, head } = headWith(
      route,
      { page: mockPage() },
      { params: { slug: 'nope', id: 'nope', tag: 'nope' } },
      'notFound'
    );

    expect(head?.scripts).toEqual(jsonLd);
    expect(readQuery).toHaveBeenCalledWith({
      query: PageDocument,
      variables: { slug: '404' },
    });
  });
});
