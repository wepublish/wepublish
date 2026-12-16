import type { Mock } from 'vitest';
import { skipAnswerCache } from '@wepublish/public-content-cache/api';
import { TeaserListBlockResolver } from './teaser-list.resolver';
import { TeaserListBlock, TeaserListBlockSort } from './teaser-list.model';
import { TeaserType } from './teaser.model';

vi.mock('@wepublish/public-content-cache/api', async importOriginal => ({
  ...(await importOriginal<
    typeof import('@wepublish/public-content-cache/api')
  >()),
  skipAnswerCache: vi.fn(),
}));

describe('TeaserListBlockResolver most read articles', () => {
  const parent = {
    teaserType: TeaserType.Article,
    sort: TeaserListBlockSort.HotAndTrending,
    skip: 0,
    take: 3,
    filter: {},
  } as unknown as TeaserListBlock;
  const context = { req: {} };

  const resolverWith = (getMostViewedArticles: Mock) =>
    new TeaserListBlockResolver({} as never, {} as never, {} as never, {
      getMostViewedArticles,
    });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows no teasers when the lookup failed and keeps that answer out of the anonymous answer cache', async () => {
    const resolver = resolverWith(
      vi.fn().mockRejectedValue(new Error('GA4 unavailable'))
    );

    await expect(resolver.teasers(parent, context)).resolves.toEqual([]);

    expect(skipAnswerCache).toHaveBeenCalledWith(context);
  });

  it('lets the answer be cached when the lookup worked', async () => {
    const resolver = resolverWith(
      vi.fn().mockResolvedValue([{ id: 'article-1' }])
    );

    await expect(resolver.teasers(parent, context)).resolves.toEqual([
      expect.objectContaining({
        articleID: 'article-1',
        type: TeaserType.Article,
      }),
    ]);

    expect(skipAnswerCache).not.toHaveBeenCalled();
  });
});

describe('TeaserListBlockResolver filter rules', () => {
  const where = {
    OR: [
      { id: { in: ['item-1'] } },
      { tags: { some: { id: { in: ['tag-2'] } } } },
    ],
  };
  const block = (teaserType: TeaserType) =>
    ({
      teaserType,
      sort: TeaserListBlockSort.PublishedAt,
      skip: 0,
      take: 3,
      filter: { tags: ['tag-1'], where },
    }) as unknown as TeaserListBlock;

  it('passes the rules on with the tags when listing articles', async () => {
    const getArticles = vi.fn().mockResolvedValue({ nodes: [] });
    const resolver = new TeaserListBlockResolver(
      {} as never,
      { getArticles } as never,
      {} as never,
      {} as never
    );

    await resolver.teasers(block(TeaserType.Article), {});

    expect(getArticles).toHaveBeenCalledWith(
      expect.objectContaining({
        filter: { tags: ['tag-1'], where, published: true },
      })
    );
  });

  it('leaves the rules out when listing pages', async () => {
    const getPages = vi.fn().mockResolvedValue({ nodes: [] });
    const resolver = new TeaserListBlockResolver(
      {} as never,
      {} as never,
      { getPages } as never,
      {} as never
    );

    await resolver.teasers(block(TeaserType.Page), {});

    expect(getPages).toHaveBeenCalledWith(
      expect.objectContaining({
        filter: { tags: ['tag-1'], published: true },
      })
    );
  });

  it('leaves the rules out when listing events', async () => {
    const getEvents = vi.fn().mockResolvedValue({ nodes: [] });
    const resolver = new TeaserListBlockResolver(
      { getEvents } as never,
      {} as never,
      {} as never,
      {} as never
    );

    await resolver.teasers(block(TeaserType.Event), {});

    expect(getEvents).toHaveBeenCalledWith(
      expect.objectContaining({ filter: { tags: ['tag-1'] } })
    );
  });
});
