import { mockArticle, mockPage, mockTag } from '@wepublish/mocks/website';
import {
  ArticleDocument,
  PageDocument,
  TagDocument,
  TagType,
} from '@wepublish/website/api';

import { Route as ArticleBySlug } from '../routes/a/$slug';
import { Route as ArticleById } from '../routes/a/id/$id';
import { Route as Tag } from '../routes/a/tag/$tag';
import { Route as Archived } from '../routes/archive/$slug';
import { Route as AusgangInBern } from '../routes/ausgang-in-bern';
import { Route as Mitmachen } from '../routes/mitmachen';

type Head = (ctx: object) => { scripts?: object[]; meta?: object[] };

const headWith = (
  route: { options: object },
  cached: object,
  ctx: object = {}
) => {
  const readQuery = vi.fn().mockReturnValue(cached);
  const head = (route.options as { head?: Head }).head?.({
    match: { context: { apolloClient: { readQuery } } },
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
    ['/archive/$slug', Archived, { slug: 'some-article' }],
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

  it('/a/tag/$tag reads the tag the loader fetched', () => {
    const { readQuery, head } = headWith(
      Tag,
      { tag: mockTag() },
      { params: { tag: 'bern' } }
    );

    expect(head?.scripts).toEqual(jsonLd);
    expect(readQuery).toHaveBeenCalledWith({
      query: TagDocument,
      variables: { tag: 'bern', type: TagType.Article },
    });
  });

  it('/mitmachen reads the CMS page the loader fetched', () => {
    const { readQuery, head } = headWith(Mitmachen, { page: mockPage() });

    expect(head?.scripts).toEqual(jsonLd);
    expect(readQuery).toHaveBeenCalledWith({
      query: PageDocument,
      variables: { slug: 'mitmachen' },
    });
  });

  it('/ausgang-in-bern reads the article the loader picked', () => {
    const { readQuery, head } = headWith(
      AusgangInBern,
      { article: mockArticle() },
      { loaderData: { articleId: 'a1' } }
    );

    expect(head?.scripts).toEqual(jsonLd);
    expect(head?.meta ?? []).toEqual([]);
    expect(readQuery).toHaveBeenCalledWith({
      query: ArticleDocument,
      variables: { id: 'a1' },
    });
  });

  it('/ausgang-in-bern without an article carries the site title', () => {
    const { head } = headWith(AusgangInBern, null as never, {
      loaderData: { articleId: null },
    });

    expect(head?.scripts ?? []).toEqual([]);
    expect(head?.meta).toEqual([{ title: expect.any(String) }]);
  });
});
