import {
  ArticleDocument,
  EventDocument,
  PageDocument,
  TagDocument,
  TagType,
} from '@wepublish/website/api';

import { articleByIdRoute, articleBySlugRoute, tagRoute } from './articles';
import { homePageRoute, pageByIdRoute, pageBySlugRoute } from './content';
import { eventRoute } from './events';
import { pageJsonLdHead } from './json-ld';

vi.mock('@wepublish/article/website', () => ({
  getArticleSEO: (article: { id: string }) => ({
    schema: { '@type': 'NewsArticle', id: article.id },
  }),
}));
vi.mock('@wepublish/page/website', () => ({
  PageContainer: () => null,
  getPageSEO: (page: { id: string }) => ({
    schema: { '@type': 'WebPage', id: page.id },
  }),
}));
vi.mock('@wepublish/event/website', () => ({
  EventContainer: () => null,
  getEventSEO: (event: { id: string }) => ({
    schema: { '@type': 'Event', id: event.id },
  }),
}));
vi.mock('@wepublish/tag/website', () => ({
  getTagSEO: (tag: { id: string }) => ({
    schema: { '@type': 'WebPage', id: tag.id },
  }),
}));
vi.mock('../pages/article-page', () => ({ ArticlePage: () => null }));
vi.mock('../pages/article-list-page', () => ({ ArticleListPage: () => null }));
vi.mock('../pages/event-list-page', () => ({ EventListPage: () => null }));
vi.mock('../pages/tag-page', () => ({
  DEFAULT_TAG_TAKE: 25,
  TagPage: () => null,
}));
vi.mock('../pages/page-page', () => ({ loadPage: vi.fn() }));
vi.mock('../pages/404-page', () => ({ FourOhFourPage: () => null }));
vi.mock('../apollo', () => ({ mergeApolloCache: vi.fn() }));

/**
 * The loaders put the content into the router's Apollo cache; `head()` reads
 * it back from there instead of the loader returning the schema, which would
 * serialise the whole article text into the page a second time. The variables
 * must be exactly the ones the loader queried with, or the read misses.
 */
const headWith = (cached: Record<string, unknown> | null) => {
  const readQuery = vi.fn().mockReturnValue(cached);
  const head = (
    route: { head: (ctx: never) => unknown },
    params: Record<string, string> = {}
  ) =>
    route.head({
      match: { context: { apolloClient: { readQuery } } },
      params,
    } as never);

  return { readQuery, head };
};

const jsonLd = (schema: object) => ({
  scripts: [{ type: 'application/ld+json', children: JSON.stringify(schema) }],
});

describe('JSON-LD in the route head', () => {
  it('puts the article schema into the head, read by slug', () => {
    const { readQuery, head } = headWith({ article: { id: 'a1' } });

    expect(head(articleBySlugRoute(), { slug: 'some-article' })).toEqual(
      jsonLd({ '@type': 'NewsArticle', id: 'a1' })
    );
    expect(readQuery).toHaveBeenCalledWith({
      query: ArticleDocument,
      variables: { slug: 'some-article' },
    });
  });

  it('reads the article by id on the id route', () => {
    const { readQuery, head } = headWith({ article: { id: 'a1' } });

    head(articleByIdRoute(), { id: 'a1' });

    expect(readQuery).toHaveBeenCalledWith({
      query: ArticleDocument,
      variables: { id: 'a1' },
    });
  });

  it('puts the page schema into the head of the home page', () => {
    const { readQuery, head } = headWith({ page: { id: 'p1' } });

    expect(head(homePageRoute())).toEqual(
      jsonLd({ '@type': 'WebPage', id: 'p1' })
    );
    expect(readQuery).toHaveBeenCalledWith({
      query: PageDocument,
      variables: { slug: '' },
    });
  });

  it('reads pages by slug and by id', () => {
    const { readQuery, head } = headWith({ page: { id: 'p1' } });

    head(pageBySlugRoute(), { slug: 'impressum' });
    head(pageByIdRoute(), { id: 'p1' });

    expect(readQuery).toHaveBeenCalledWith({
      query: PageDocument,
      variables: { slug: 'impressum' },
    });
    expect(readQuery).toHaveBeenCalledWith({
      query: PageDocument,
      variables: { id: 'p1' },
    });
  });

  it('reads a page with a fixed slug for routes with their own loader', () => {
    const { readQuery } = headWith({ page: { id: 'p1' } });

    expect(
      pageJsonLdHead({ slug: 'mitmachen' })({
        match: { context: { apolloClient: { readQuery } } },
      } as never)
    ).toEqual(jsonLd({ '@type': 'WebPage', id: 'p1' }));
    expect(readQuery).toHaveBeenCalledWith({
      query: PageDocument,
      variables: { slug: 'mitmachen' },
    });
  });

  it('puts the event schema into the head', () => {
    const { readQuery, head } = headWith({ event: { id: 'e1' } });

    expect(head(eventRoute(), { id: 'e1' })).toEqual(
      jsonLd({ '@type': 'Event', id: 'e1' })
    );
    expect(readQuery).toHaveBeenCalledWith({
      query: EventDocument,
      variables: { id: 'e1' },
    });
  });

  it('puts the tag schema into the head', () => {
    const { readQuery, head } = headWith({ tag: { id: 't1' } });

    expect(head(tagRoute(), { tag: 'politik' })).toEqual(
      jsonLd({ '@type': 'WebPage', id: 't1' })
    );
    expect(readQuery).toHaveBeenCalledWith({
      query: TagDocument,
      variables: { tag: 'politik', type: TagType.Article },
    });
  });

  it('adds nothing when the content is not in the cache', () => {
    const { head } = headWith(null);

    expect(head(articleBySlugRoute(), { slug: 'missing' })).toEqual({
      scripts: [],
    });
    expect(head(pageBySlugRoute(), { slug: 'missing' })).toEqual({
      scripts: [],
    });
  });

  /**
   * TanStack writes head script children into the HTML unescaped, and the
   * schema carries editor text: a `</script>` in it must not end the tag.
   */
  it('escapes what could close the script tag', () => {
    const { head } = headWith({ article: { id: '</script><b>&' } });

    const [script] = (
      head(articleBySlugRoute(), { slug: 'x' }) as {
        scripts: { children: string }[];
      }
    ).scripts;

    expect(script.children).not.toMatch(/[<>&]/);
    expect(JSON.parse(script.children)).toEqual({
      '@type': 'NewsArticle',
      id: '</script><b>&',
    });
  });
});
