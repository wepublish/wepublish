import { mockArticle, mockPage } from '@wepublish/mocks/website';
import { ArticleDocument, PageDocument } from '@wepublish/website/api';

import { Route as PageBySlug } from '../routes/$locale/$slug';
import { Route as ArticleBySlug } from '../routes/$locale/a/$slug';
import { Route as ArticleById } from '../routes/$locale/a/id/$id';
import { Route as PageById } from '../routes/$locale/id/$id';
import { Route as Home } from '../routes/$locale/index';

type Head = (ctx: object) => { scripts?: object[] };

const headWith = (route: { options: object }, cached: object, params = {}) => {
  const readQuery = vi.fn().mockReturnValue(cached);
  const head = (route.options as { head?: Head }).head?.({
    match: { context: { apolloClient: { readQuery }, locale: 'fr' } },
    params,
  });

  return { readQuery, head };
};

const jsonLd = [expect.objectContaining({ type: 'application/ld+json' })];

// The Head shim drops the SEO components' JSON-LD; each route here has its own loader, so it puts it into <head>.
describe('JSON-LD in <head>', () => {
  it.each([
    ['/$locale/', Home, {}, { slug: '-fr' }],
    ['/$locale/$slug', PageBySlug, { slug: 'vision' }, { slug: 'vision-fr' }],
    ['/$locale/id/$id', PageById, { id: 'p1' }, { slug: '-fr', id: 'p1' }],
  ])(
    '%s reads the page the loader fetched for the locale',
    (_path, route, params, variables) => {
      const { readQuery, head } = headWith(route, { page: mockPage() }, params);

      expect(head?.scripts).toEqual(jsonLd);
      expect(readQuery).toHaveBeenCalledWith({
        query: PageDocument,
        variables,
      });
    }
  );

  it.each([
    ['/$locale/a/$slug', ArticleBySlug, { slug: 'news' }, { slug: 'news-fr' }],
    ['/$locale/a/id/$id', ArticleById, { id: 'a1' }, { id: 'a1' }],
  ])(
    '%s reads the article the loader fetched',
    (_path, route, params, variables) => {
      const { readQuery, head } = headWith(
        route,
        { article: mockArticle() },
        params
      );

      expect(head?.scripts).toEqual(jsonLd);
      expect(readQuery).toHaveBeenCalledWith({
        query: ArticleDocument,
        variables,
      });
    }
  );
});
