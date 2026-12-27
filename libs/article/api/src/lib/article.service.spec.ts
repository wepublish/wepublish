import { NamespacedCacheTestingModule } from '@wepublish/kv-ttl-cache/api/testing';
import {
  PUBLIC_CONTENT_SHARED_NAMESPACES,
  PublicContentCacheInvalidator,
} from '@wepublish/public-content-cache/api';
import { Test, TestingModule } from '@nestjs/testing';
import { ArticleService, createArticleFilter } from './article.service';
import { Article, PrismaClient, TaggedArticles } from '@prisma/client';
import { ArticleDataloaderService } from './article-dataloader.service';
import { DateFilterComparison, SortOrder } from '@wepublish/utils/api';
import { ArticleListArgs, ArticleSort } from './article.model';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { TrackingPixelService } from '@wepublish/tracking-pixel/api';
import { mapBlockUnionMap } from '@wepublish/block-content/api';
import { ArticlePublicationWatcher } from './article-publication.watcher';
import type { Mock } from 'vitest';

vi.mock('@wepublish/block-content/api');

describe('ArticleService', () => {
  let service: ArticleService;
  let prismaMock: {
    $queryRaw: Mock;
    articleTrackingPixels: {
      [method in keyof PrismaClient['articleTrackingPixels']]?: Mock;
    };
    article: { [method in keyof PrismaClient['article']]?: Mock };
    articleRevision: {
      [method in keyof PrismaClient['articleRevision']]?: Mock;
    };
    taggedArticles: {
      [method in keyof PrismaClient['taggedArticles']]?: Mock;
    };
  };
  let trackingPixelMock: { [method in keyof TrackingPixelService]?: Mock };
  let publicContentCache: {
    invalidate: Mock;
    invalidateDraft: Mock;
    invalidateAt: Mock;
    invalidateNavigations: Mock;
    invalidateArticlePages: Mock;
    invalidateArticleLayout: Mock;
  };
  let publicationWatcher: { schedule: Mock };

  beforeAll(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2023-01-01'));
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  beforeEach(async () => {
    prismaMock = {
      $queryRaw: vi.fn(),
      article: {
        count: vi.fn(),
        findMany: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        delete: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      articleRevision: {
        updateMany: vi.fn(),
        update: vi.fn(),
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
      },
      articleTrackingPixels: {
        createMany: vi.fn(),
        findMany: vi.fn(),
      },
      taggedArticles: {
        findMany: vi.fn(),
      },
    };

    publicContentCache = {
      invalidate: vi.fn().mockResolvedValue(undefined),
      invalidateDraft: vi.fn().mockResolvedValue(undefined),
      invalidateAt: vi.fn(),
      invalidateNavigations: vi.fn().mockResolvedValue(undefined),
      invalidateArticlePages: vi.fn().mockResolvedValue(undefined),
      invalidateArticleLayout: vi.fn().mockResolvedValue(undefined),
    };

    publicationWatcher = { schedule: vi.fn() };

    trackingPixelMock = {
      addMissingArticleTrackingPixels: vi.fn(),
      getArticlePixels: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      imports: [
        NamespacedCacheTestingModule.forRoot({
          sharedNamespaces: PUBLIC_CONTENT_SHARED_NAMESPACES,
        }),
      ],
      providers: [
        ArticleService,
        { provide: PrismaClient, useValue: prismaMock },
        { provide: TrackingPixelService, useValue: trackingPixelMock },
        {
          provide: PublicContentCacheInvalidator,
          useValue: publicContentCache,
        },
        {
          provide: ArticlePublicationWatcher,
          useValue: publicationWatcher,
        },
        {
          provide: ArticleDataloaderService,
          useValue: {
            prime: vi.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<ArticleService>(ArticleService);
  });

  const isQueryTree = (strings: TemplateStringsArray) =>
    strings.join('').includes('querytree(');

  const searchFinds = (
    found: { id: string }[],
    tree: string | null = "'bodi'"
  ) =>
    prismaMock.$queryRaw.mockImplementation(
      async (strings: TemplateStringsArray) =>
        isQueryTree(strings) ? [{ tree }] : found
    );

  const searchCall = () =>
    prismaMock.$queryRaw.mock.calls.find(([strings]) => !isQueryTree(strings));

  it('should query an article by slug', async () => {
    prismaMock.article.findFirst?.mockResolvedValue({});
    await service.getArticleBySlug('Some-Slug');

    expect(prismaMock.article.findFirst?.mock.calls[0]).toMatchSnapshot();
  });

  it('should query articles based on filter', async () => {
    prismaMock.article.findMany?.mockResolvedValue([]);
    searchFinds([{ id: '1234' }, { id: '1235' }]);

    await service.getArticles({
      filter: {
        authors: ['1234'],
        tags: ['1234'],
        excludeIds: ['1234'],
        ids: ['12345'],
        peerId: '1234',
        includeHidden: false,
        excludeHideAuthor: true,
        preTitle: 'preTitle',
        title: 'title',
        lead: 'lead',
        publicationDateFrom: {
          date: new Date('2025z-01-01'),
          comparison: DateFilterComparison.LowerThan,
        },
        publicationDateTo: {
          date: new Date('2030-01-01'),
          comparison: DateFilterComparison.LowerThan,
        },
        shared: true,
        draft: true,
        pending: true,
        published: true,
      },
      sort: ArticleSort.PublishedAt,
      order: SortOrder.Ascending,
      skip: 5,
      take: 5,
    });

    expect(searchCall()).toMatchSnapshot();
    expect(prismaMock.article.findMany?.mock.calls[0]).toMatchSnapshot();
    expect(prismaMock.article.count?.mock.calls[0]).toMatchSnapshot();
  });

  describe('createArticleFilter tag filters', () => {
    it('should include only articles having at least one of the given tags', () => {
      expect(createArticleFilter({ tags: ['tag-1', 'tag-2'] })).toEqual({
        AND: [
          { tags: { some: { tagId: { in: ['tag-1', 'tag-2'] } } } },
          { hidden: false },
        ],
      });
    });

    it('should exclude articles having any of the tagsNotIn tags', () => {
      // `none` keeps untagged articles and drops articles carrying an
      // excluded tag even when they also have other tags
      expect(createArticleFilter({ tagsNotIn: ['tag-excluded'] })).toEqual({
        AND: [
          { tags: { none: { tagId: { in: ['tag-excluded'] } } } },
          { hidden: false },
        ],
      });
    });

    it('should include only articles having every one of the allTagsIn tags', () => {
      expect(createArticleFilter({ allTagsIn: ['tag-1', 'tag-2'] })).toEqual({
        AND: [
          {
            AND: [
              { tags: { some: { tagId: 'tag-1' } } },
              { tags: { some: { tagId: 'tag-2' } } },
            ],
          },
          { hidden: false },
        ],
      });
    });

    it('should combine tags and tagsNotIn so both must hold', () => {
      expect(
        createArticleFilter({ tags: ['tag-1'], tagsNotIn: ['tag-excluded'] })
      ).toEqual({
        AND: [
          { tags: { some: { tagId: { in: ['tag-1'] } } } },
          { tags: { none: { tagId: { in: ['tag-excluded'] } } } },
          { hidden: false },
        ],
      });
    });
  });

  it('should query articles based on full text search', async () => {
    prismaMock.article.findMany?.mockResolvedValue([]);
    searchFinds([{ id: '1234' }, { id: '1235' }]);

    await service.getArticles({
      filter: {
        authors: ['1234'],
        tags: ['1234'],
        excludeIds: ['1234'],
        peerId: '1234',
        includeHidden: false,
        excludeHideAuthor: true,
        preTitle: 'preTitle',
        title: 'title',
        lead: 'lead',
        body: 'body',
        publicationDateFrom: {
          date: new Date('2025z-01-01'),
          comparison: DateFilterComparison.LowerThan,
        },
        publicationDateTo: {
          date: new Date('2030-01-01'),
          comparison: DateFilterComparison.LowerThan,
        },
        shared: true,
        draft: true,
        pending: true,
        published: true,
      },
      sort: ArticleSort.PublishedAt,
      order: SortOrder.Ascending,
      skip: 5,
      take: 5,
    });

    expect(searchCall()).toMatchSnapshot();
    expect(prismaMock.article.findMany?.mock.calls[0]).toMatchSnapshot();
    expect(prismaMock.article.count?.mock.calls[0]).toMatchSnapshot();
  });

  it.each([
    ['nothing', [], undefined, []],
    ['nothing that was asked for', [{ id: 'a' }], ['b'], []],
    [
      'some of what was asked for',
      [{ id: 'a' }, { id: 'b' }],
      ['b', 'c'],
      ['b'],
    ],
    ['something', [{ id: 'a' }], undefined, ['a']],
  ])(
    'returns only what the full text search found: %s',
    async (_name, found, ids, expected) => {
      prismaMock.article.findMany?.mockResolvedValue([]);
      searchFinds(found);

      await service.getArticles({
        filter: { body: 'nowhere', ids },
      } as ArticleListArgs);

      expect(
        JSON.stringify(prismaMock.article.findMany?.mock.calls[0][0].where)
      ).toContain(JSON.stringify({ id: { in: expected } }));
    }
  );

  describe('full text search', () => {
    it.each([
      ['only words that must not be in the text', '-Basel', 'T'],
      ['an alternative that must not be in the text', 'Basel or -Zürich', 'T'],
      ['only stop words', 'und der', ''],
      ['nothing to search', '', null],
    ])(
      'finds nothing without scanning the texts for %s',
      async (_name, query, tree) => {
        searchFinds([{ id: 'a' }], tree);

        await expect(service.performFullTextSearch(query)).resolves.toEqual([]);
        expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(1);
        expect(prismaMock.$queryRaw.mock.calls[0][0].join('')).toContain(
          "querytree(websearch_to_tsquery('german', "
        );
        expect(prismaMock.$queryRaw.mock.calls[0].slice(1)).toEqual([query]);
      }
    );

    it('searches when a word must be in the text, also beside one that must not', async () => {
      searchFinds([{ id: 'a' }], "'basel'");

      await expect(
        service.performFullTextSearch('Basel -Zürich')
      ).resolves.toEqual(['a']);
      expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(2);
      expect(searchCall()?.slice(1)).toEqual(['Basel -Zürich']);
    });

    it('lists no article for a body of only negated words', async () => {
      prismaMock.article.findMany?.mockResolvedValue([]);
      searchFinds([{ id: 'a' }], 'T');

      await service.getArticles({
        filter: { body: '-Basel' },
      } as ArticleListArgs);

      expect(searchCall()).toBeUndefined();
      expect(
        JSON.stringify(prismaMock.article.findMany?.mock.calls[0][0].where)
      ).toContain(JSON.stringify({ id: { in: [] } }));
    });
  });

  it('should query articles on all revisions', async () => {
    prismaMock.article.findMany?.mockResolvedValue([]);
    searchFinds([]);

    await service.getArticles({
      filter: {
        authors: ['1234'],
        tags: ['1234'],
        excludeIds: ['1234'],
        ids: ['12345'],
        peerId: '1234',
        includeHidden: false,
        excludeHideAuthor: true,
        preTitle: 'preTitle',
        title: 'title',
        lead: 'lead',
        body: 'body',
        publicationDateFrom: {
          date: new Date('2025z-01-01'),
          comparison: DateFilterComparison.LowerThan,
        },
        publicationDateTo: {
          date: new Date('2030-01-01'),
          comparison: DateFilterComparison.LowerThan,
        },
        shared: true,
      },
      sort: ArticleSort.PublishedAt,
      order: SortOrder.Ascending,
      skip: 5,
      take: 5,
    });

    expect(searchCall()).toMatchSnapshot();
    expect(prismaMock.article.findMany?.mock.calls[0]).toMatchSnapshot();
    expect(prismaMock.article.count?.mock.calls[0]).toMatchSnapshot();
  });

  it('should query articles using cursor based pagination', async () => {
    prismaMock.article.findMany?.mockResolvedValue([]);

    await service.getArticles({
      cursorId: '1234',
    });

    expect(prismaMock.article.findMany?.mock.calls[0]).toMatchSnapshot();
    expect(prismaMock.article.count?.mock.calls[0]).toMatchSnapshot();
  });

  it('should return paginated articles', async () => {
    prismaMock.article.findMany?.mockResolvedValue([
      { id: '123' },
      { id: '321' },
    ]);
    prismaMock.article.count?.mockResolvedValue(1000);

    const result = await service.getArticles({
      take: 1,
      skip: 5,
    });

    expect(result).toMatchSnapshot();
  });

  it('should create an article', async () => {
    prismaMock.article.create?.mockResolvedValue({
      id: '1234',
    } as Partial<Article>);

    await service.createArticle(
      {
        breaking: false,
        disableComments: false,
        hidden: false,
        hideAuthor: false,
        shared: false,
        properties: [{ id: '123', key: 'key', value: 'value', public: true }],
        socialMediaAuthorIds: ['1234', '12345'],
        tagIds: ['1234', '12345'],
        authors: [
          { authorId: '1234', role: 'Text' },
          { authorId: '12345', role: 'Bilder' },
        ],
        blocks: [
          {
            title: {
              title: 'Title',
              lead: 'Lead',
            },
          },
        ],
      },
      '1234'
    );

    expect(prismaMock.article.create?.mock.calls[0]).toMatchSnapshot();
    expect(
      prismaMock.articleTrackingPixels.createMany?.mock.calls[0]
    ).toMatchSnapshot();
    // make sure mapBlockUnionMap is called
    expect((mapBlockUnionMap as Mock).mock.calls[0]).toMatchSnapshot();
  });

  it('should not create tracking pixels for peer articles', async () => {
    prismaMock.article.create?.mockResolvedValue({
      id: '1234',
      peerId: '1234',
    } as Partial<Article>);

    await service.createArticle(
      {
        breaking: false,
        disableComments: false,
        hidden: false,
        hideAuthor: false,
        shared: false,
        properties: [],
        socialMediaAuthorIds: [],
        tagIds: [],
        authors: [],
        blocks: [],
      },
      '1234'
    );

    expect(prismaMock.articleTrackingPixels.createMany).not.toHaveBeenCalled();
  });

  it('should lowercase the slug when creating an article', async () => {
    prismaMock.article.create?.mockResolvedValue({
      id: '1234',
    } as Partial<Article>);

    await service.createArticle(
      {
        slug: 'Some-Slug',
        breaking: false,
        disableComments: false,
        hidden: false,
        hideAuthor: false,
        shared: false,
        properties: [],
        socialMediaAuthorIds: [],
        tagIds: [],
        authors: [],
        blocks: [],
      },
      '1234'
    );

    expect(prismaMock.article.create?.mock.calls[0][0].data.slug).toBe(
      'some-slug'
    );
  });

  it.each([
    ['Some-Slug', 'some-slug'],
    [null, null],
    [undefined, undefined],
  ])(
    'should normalize the slug %p to %p when updating an article',
    async (slug, expected) => {
      prismaMock.article.findUnique?.mockResolvedValue({
        id: '123',
        tags: [],
      });

      await service.updateArticle(
        {
          id: '123',
          slug: slug as string | undefined,
          breaking: false,
          disableComments: false,
          hidden: false,
          hideAuthor: false,
          shared: false,
          properties: [],
          socialMediaAuthorIds: [],
          tagIds: [],
          authors: [],
          blocks: [],
        },
        '1234'
      );

      expect(prismaMock.article.update?.mock.calls[0][0].data.slug).toBe(
        expected
      );
    }
  );

  it('should update an article', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '123',
      tags: [
        { tagId: '1', articleId: '123' },
        { tagId: '1234', articleId: '123' },
      ] as Array<Partial<TaggedArticles>>,
    });

    await service.updateArticle(
      {
        id: '123',
        breaking: false,
        disableComments: false,
        hidden: false,
        hideAuthor: false,
        shared: false,
        properties: [{ id: '123', key: 'key', value: 'value', public: true }],
        socialMediaAuthorIds: ['1234', '12345'],
        tagIds: ['1234', '12345'],
        authors: [
          { authorId: '1234', role: 'Text' },
          { authorId: '12345', role: 'Bilder' },
        ],
        blocks: [
          {
            title: {
              title: 'Title',
              lead: 'Lead',
            },
          },
        ],
      },
      '1234'
    );

    expect(prismaMock.article.findUnique?.mock.calls[0]).toMatchSnapshot();
    expect(prismaMock.article.update?.mock.calls[0]).toMatchSnapshot();
    // make sure mapBlockUnionMap is called
    expect((mapBlockUnionMap as Mock).mock.calls[0]).toMatchSnapshot();
  });

  it('should delete an article', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({});
    await service.deleteArticle('1234');

    expect(prismaMock.article.delete?.mock.calls[0]).toMatchSnapshot();
  });

  it('should publish a revision', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
      publishedAt: undefined,
      revisions: [
        {
          id: '1234-1234',
        },
      ],
    });

    await service.publishArticle('1234', new Date('2025-01-01'));
    expect(prismaMock.article.update?.mock.calls[0]).toMatchSnapshot();
  });

  it('should override the original publication date if the original date is in the future', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
      publishedAt: new Date('2025-01-01'),
      revisions: [
        {
          id: '1234-1234',
        },
      ],
    });

    await service.publishArticle('1234', new Date('2026-01-01'));
    expect(prismaMock.article.update?.mock.calls[0]).toMatchSnapshot();
  });

  it('should override the original publication date if older', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
      publishedAt: new Date('2023-01-01'),
      revisions: [
        {
          id: '1234-1234',
        },
      ],
    });

    await service.publishArticle('1234', new Date('2022-01-01'));
    expect(prismaMock.article.update?.mock.calls[0]).toMatchSnapshot();
  });

  it('should not override the original publication date if newer', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
      publishedAt: new Date('2022-01-01'),
      revisions: [
        {
          id: '1234-1234',
        },
      ],
    });

    await service.publishArticle('1234', new Date('2023-01-01'));
    expect(prismaMock.article.update?.mock.calls[0]).toMatchSnapshot();
  });

  it('should unpublish & archive all pending revisions on publish', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
      revisions: [
        {
          id: '1234-1234',
        },
      ],
    });

    await service.publishArticle('1234', new Date('2025-01-01'));
    expect(
      prismaMock.articleRevision.updateMany?.mock.calls[0]
    ).toMatchSnapshot();
  });

  it('publishes the newest revision that was not thrown away, and keeps it when it is the planned one', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
      revisions: [{ id: 'planned' }],
    });

    await service.publishArticle('1234', new Date('2025-01-01'));

    expect(
      prismaMock.article.findUnique?.mock.calls[0][0].include.revisions.where
    ).toEqual({
      OR: [{ archivedAt: null }, { publishedAt: { not: null } }],
    });
    expect(
      prismaMock.articleRevision.updateMany?.mock.calls[0][0].where
    ).toMatchObject({ articleId: '1234', id: { not: 'planned' } });
  });

  it('keeps the newest revision that was not thrown away as the draft after unpublishing', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({ id: '1234' });
    prismaMock.articleRevision.findFirst?.mockResolvedValue({ id: 'kept' });
    prismaMock.article.update?.mockResolvedValue({
      id: '1234',
      revisions: [{ id: 'thrown-away' }],
    });

    await service.unpublishArticle('1234');

    expect(prismaMock.articleRevision.findFirst?.mock.calls[0][0]).toEqual({
      where: {
        articleId: '1234',
        OR: [{ archivedAt: null }, { publishedAt: { not: null } }],
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    expect(prismaMock.articleRevision.update).toHaveBeenCalledWith({
      where: { id: 'kept' },
      data: { archivedAt: null },
    });
  });

  it('falls back to the newest revision when every one was thrown away', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
      revisions: [],
    });
    prismaMock.articleRevision.findFirst?.mockResolvedValue({ id: 'newest' });

    await service.publishArticle('1234', new Date('2025-01-01'));

    expect(prismaMock.articleRevision.findFirst).toHaveBeenCalledWith({
      where: { articleId: '1234' },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    expect(
      prismaMock.articleRevision.updateMany?.mock.calls[0][0].where
    ).toMatchObject({ id: { not: 'newest' } });
    expect(
      prismaMock.article.update?.mock.calls[0][0].data.revisions.update.where
    ).toEqual({ id: 'newest' });

    prismaMock.articleRevision.findFirst?.mockReset();
    prismaMock.articleRevision.findFirst
      ?.mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'newest' });
    prismaMock.article.update?.mockResolvedValue({ id: '1234', revisions: [] });

    await service.unpublishArticle('1234');

    expect(prismaMock.articleRevision.update).toHaveBeenCalledWith({
      where: { id: 'newest' },
      data: { archivedAt: null },
    });
  });

  it('should unpublish an article', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
    });
    prismaMock.articleRevision.findFirst?.mockResolvedValue({
      id: '1234-1234',
    });

    prismaMock.article.update?.mockResolvedValue({
      id: '1234',
      revisions: [
        {
          id: '1234-1234',
        },
        {
          id: '1234-1235',
        },
      ],
    });

    await service.unpublishArticle('1234');

    expect(prismaMock.article.update?.mock.calls[0]).toMatchSnapshot();
    expect(prismaMock.articleRevision.update?.mock.calls[0]).toMatchSnapshot();
  });

  it.each([
    [
      'publishing',
      () => service.publishArticle('1234', new Date('2025-01-01')),
    ],
    ['unpublishing', () => service.unpublishArticle('1234')],
    ['deleting', () => service.deleteArticle('1234')],
  ])('clears cached graphql answers after %s a article', async (_, change) => {
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
      revisions: [{ id: '1234-1234' }],
    });
    prismaMock.article.update?.mockResolvedValue({ id: '1234', revisions: [] });

    await change();

    expect(publicContentCache.invalidate).toHaveBeenCalledWith('articles');
  });

  it.each([
    [
      'publishing',
      () => service.publishArticle('1234', new Date('2025-01-01')),
    ],
    ['unpublishing', () => service.unpublishArticle('1234')],
    ['deleting', () => service.deleteArticle('1234')],
  ])(
    'tells the websites the article page changed after %s a article',
    async (_, change) => {
      prismaMock.article.findUnique?.mockResolvedValue({
        id: '1234',
        slug: 'one',
        revisions: [{ id: '1234-1234' }],
      });
      prismaMock.article.update?.mockResolvedValue({
        id: '1234',
        slug: 'one',
        revisions: [],
      });

      await change();

      expect(publicContentCache.invalidateArticlePages).toHaveBeenCalledWith(
        expect.objectContaining({ id: '1234', slug: 'one' })
      );
    }
  );

  it.each([
    ['unpublishing', () => service.unpublishArticle('1234')],
    ['deleting', () => service.deleteArticle('1234')],
  ])(
    'tells the websites to rebuild every article page after %s a article, since other articles show its teaser',
    async (_, change) => {
      prismaMock.article.findUnique?.mockResolvedValue({
        id: '1234',
        slug: 'one',
        revisions: [{ id: '1234-1234' }],
      });
      prismaMock.article.update?.mockResolvedValue({
        id: '1234',
        slug: 'one',
        revisions: [],
      });

      await change();

      expect(publicContentCache.invalidateArticleLayout).toHaveBeenCalled();
    }
  );

  it('leaves the other article pages alone after publishing a article', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
      slug: 'one',
      revisions: [{ id: '1234-1234' }],
    });
    prismaMock.article.update?.mockResolvedValue({ id: '1234', slug: 'one' });

    await service.publishArticle('1234', new Date('2025-01-01'));

    expect(publicContentCache.invalidateArticleLayout).not.toHaveBeenCalled();
  });

  it('tells the websites about the old and the new slug after updating a published article', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
      slug: 'old',
      publishedAt: new Date('2022-01-01'),
      tags: [],
    });
    prismaMock.article.update?.mockResolvedValue({ id: '1234', slug: 'new' });

    await service.updateArticle(
      {
        id: '1234',
        slug: 'new',
        tagIds: [],
        authors: [],
        socialMediaAuthorIds: [],
        blocks: [],
      } as any,
      '1'
    );

    expect(publicContentCache.invalidateArticlePages).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1234', slug: 'old' }),
      expect.objectContaining({ id: '1234', slug: 'new' })
    );
  });

  it('schedules a clear for the moment a article goes live', async () => {
    const publishedAt = new Date('2023-01-01T00:00:20.000Z');
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
      revisions: [{ id: '1234-1234' }],
    });
    prismaMock.article.update?.mockResolvedValue({ id: '1234' });

    await service.publishArticle('1234', publishedAt);

    expect(publicationWatcher.schedule).toHaveBeenCalledWith(publishedAt);
  });

  it('schedules a clear for the moment a new revision of a published article goes live', async () => {
    const publishedAt = new Date('2023-01-01T00:00:20.000Z');
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
      slug: 'news',
      publishedAt: new Date('2022-06-01'),
      revisions: [{ id: '1234-1234' }],
    });
    prismaMock.article.update?.mockResolvedValue({ id: '1234' });

    await service.publishArticle('1234', publishedAt);

    expect(publicationWatcher.schedule).toHaveBeenCalledWith(publishedAt);
  });

  it('clears cached navigations after deleting a article', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({ id: '1234' });

    await service.deleteArticle('1234');

    expect(publicContentCache.invalidateNavigations).toHaveBeenCalled();
  });

  it('clears cached answers after updating a published article', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
      publishedAt: new Date('2022-01-01'),
      tags: [],
    });

    await service.updateArticle(
      {
        id: '1234',
        tagIds: [],
        authors: [],
        socialMediaAuthorIds: [],
        blocks: [],
      } as any,
      '1'
    );

    expect(publicContentCache.invalidate).toHaveBeenCalledWith('articles');
  });

  it.each([
    [
      'creating an article',
      () =>
        service.createArticle(
          {
            tagIds: [],
            authors: [],
            socialMediaAuthorIds: [],
            blocks: [],
          } as any,
          '1'
        ),
    ],
    [
      'updating an unpublished article',
      () =>
        service.updateArticle(
          {
            id: '1234',
            tagIds: [],
            authors: [],
            socialMediaAuthorIds: [],
            blocks: [],
          } as any,
          '1'
        ),
    ],
    ['duplicating an article', () => service.duplicateArticle('1234', '1')],
    [
      'restoring an article revision',
      () => service.restoreArticleRevision('1234', 'revision-1', '1'),
    ],
    ['discarding an article draft', () => service.discardArticleDraft('1234')],
  ])('clears only cached articles after %s', async (_, change) => {
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
      publishedAt: null,
      tags: [],
      revisions: [
        {
          id: 'revision-1',
          properties: [],
          authors: [],
          socialMediaAuthors: [],
        },
      ],
    });
    prismaMock.article.create?.mockResolvedValue({ id: '1234' });
    prismaMock.article.update?.mockResolvedValue({ id: '1234' });
    prismaMock.articleRevision.findUnique?.mockResolvedValue({
      id: 'revision-1',
      articleId: '1234',
      properties: [],
      authors: [],
      socialMediaAuthors: [],
    });
    prismaMock.articleRevision.findFirst?.mockResolvedValue({
      id: 'revision-2',
    });

    await change();

    expect(publicContentCache.invalidateDraft).toHaveBeenCalledWith('articles');
    expect(publicContentCache.invalidate).not.toHaveBeenCalled();
    expect(publicContentCache.invalidateArticlePages).not.toHaveBeenCalled();
  });

  describe('getSitemapArticles', () => {
    it('reads the titles and dates of the published revision, never its body', async () => {
      prismaMock.article.findMany?.mockResolvedValue([]);

      await service.getSitemapArticles({
        publishedFrom: new Date('2015-01-01'),
        publishedTo: new Date('2016-01-01'),
        order: SortOrder.Ascending,
        take: 1,
      });

      expect(prismaMock.article.findMany).toHaveBeenCalledWith({
        where: {
          hidden: false,
          publishedAt: {
            lte: new Date('2023-01-01'),
            gte: new Date('2015-01-01'),
            lt: new Date('2016-01-01'),
          },
          ArticleRevisionPublished: { isNot: null },
        },
        orderBy: { publishedAt: 'asc' },
        take: 1,
        include: {
          tags: { select: { tag: { select: { id: true, tag: true } } } },
          ArticleRevisionPublished: {
            select: {
              articleRevision: {
                select: {
                  publishedAt: true,
                  title: true,
                  seoTitle: true,
                  socialMediaTitle: true,
                },
              },
            },
          },
        },
      });
    });

    it('lists at most what one sitemap file may hold', async () => {
      prismaMock.article.findMany?.mockResolvedValue([]);

      await service.getSitemapArticles({ take: 1_000_000 });

      expect(prismaMock.article.findMany?.mock.calls[0][0].take).toBe(50_000);
    });

    it('hands back each article with its tags and published revision', async () => {
      prismaMock.article.findMany?.mockResolvedValue([
        {
          id: '1',
          slug: 'a',
          tags: [{ tag: { id: 't', tag: 'News' } }],
          ArticleRevisionPublished: { articleRevision: { title: 'A' } },
        },
      ]);

      expect(await service.getSitemapArticles({})).toEqual([
        {
          id: '1',
          slug: 'a',
          tags: [{ id: 't', tag: 'News' }],
          latest: { title: 'A' },
        },
      ]);
    });
  });

  it('should like an article', async () => {
    await service.likeArticle('1234');

    expect(prismaMock.article.update?.mock.calls[0]).toMatchSnapshot();
  });

  it('should dislike an article', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
      likes: 1,
    });

    await service.dislikeArticle('1234');

    expect(prismaMock.article.update?.mock.calls[0]).toMatchSnapshot();
  });

  it('should not dislike an article with 0 likes', async () => {
    prismaMock.article.findUnique?.mockResolvedValue({
      id: '1234',
      likes: 0,
    });

    await service.dislikeArticle('1234');

    expect(prismaMock.article.update).not.toHaveBeenCalled();
  });

  describe('version history', () => {
    const buildRevision = (overrides = {}) => ({
      id: 'rev-old',
      articleId: '1234',
      createdAt: new Date('2022-06-01'),
      publishedAt: new Date('2022-06-02'),
      archivedAt: new Date('2022-07-01'),
      userId: 'old-user',
      preTitle: 'Old preTitle',
      title: 'Old title',
      lead: 'Old lead',
      seoTitle: 'Old seo',
      canonicalUrl: 'https://example.com/old',
      hideAuthor: false,
      breaking: true,
      socialMediaTitle: 'Old sm title',
      socialMediaDescription: 'Old sm description',
      imageID: 'image-1',
      socialMediaImageID: 'image-2',
      blocks: [{ title: { title: 'Old', lead: 'Old' } }],
      properties: [{ key: 'key', value: 'value', public: true }],
      authors: [
        {
          authorId: 'author-1',
          revisionId: 'rev-old',
          role: 'Text',
          position: 0,
        },
        {
          authorId: 'author-2',
          revisionId: 'rev-old',
          role: null,
          position: 1,
        },
      ],
      socialMediaAuthors: [{ authorId: 'sm-author-1', revisionId: 'rev-old' }],
      ...overrides,
    });

    it('should return a paginated, newest-first slice of revisions', async () => {
      prismaMock.articleRevision.count?.mockResolvedValue(3);
      prismaMock.articleRevision.findMany?.mockResolvedValue([
        { id: 'r1' },
        { id: 'r2' },
      ]);

      const result = await service.getArticleRevisions({
        articleId: '1234',
        take: 2,
        skip: 0,
      });

      const findManyArg = prismaMock.articleRevision.findMany?.mock.calls[0][0];
      expect(findManyArg.where).toEqual({ articleId: '1234' });
      expect(findManyArg.orderBy).toEqual({ createdAt: 'desc' });
      expect(result.totalCount).toBe(3);
      expect(result.nodes).toHaveLength(2);
      expect(result.pageInfo.hasNextPage).toBe(false);
    });

    it('should detect a next page by over-fetching one record', async () => {
      prismaMock.articleRevision.count?.mockResolvedValue(5);
      prismaMock.articleRevision.findMany?.mockResolvedValue([
        { id: 'r1' },
        { id: 'r2' },
        { id: 'r3' },
      ]);

      const result = await service.getArticleRevisions({
        articleId: '1234',
        take: 2,
        skip: 0,
      });

      expect(result.nodes).toHaveLength(2);
      expect(result.pageInfo.hasNextPage).toBe(true);
      expect(result.pageInfo.endCursor).toBe('r2');
    });

    it('should filter revisions by user when a filter is given', async () => {
      prismaMock.articleRevision.count?.mockResolvedValue(0);
      prismaMock.articleRevision.findMany?.mockResolvedValue([]);

      await service.getArticleRevisions({
        articleId: '1234',
        filter: { userId: 'user-1' },
        take: 10,
        skip: 0,
      });

      expect(
        prismaMock.articleRevision.findMany?.mock.calls[0][0].where
      ).toEqual({ articleId: '1234', userId: 'user-1' });
    });

    it('should load a single revision by id (for preview)', async () => {
      prismaMock.articleRevision.findUnique?.mockResolvedValue({ id: 'r1' });

      await service.getRevisionById('r1');

      expect(prismaMock.articleRevision.findUnique?.mock.calls[0][0]).toEqual({
        where: { id: 'r1' },
      });
    });

    it('should restore a revision as a new draft', async () => {
      prismaMock.articleRevision.findUnique?.mockResolvedValue(buildRevision());
      prismaMock.article.update?.mockResolvedValue({ id: '1234' });

      await service.restoreArticleRevision('1234', 'rev-old', 'new-user');

      expect(prismaMock.articleRevision.findUnique?.mock.calls[0][0]).toEqual({
        where: { id: 'rev-old' },
        include: {
          authors: { orderBy: { position: 'asc' } },
          socialMediaAuthors: true,
        },
      });
      expect(prismaMock.article.update?.mock.calls[0]).toMatchSnapshot();
    });

    it('should clone content but reset identity/state on the restored draft', async () => {
      prismaMock.articleRevision.findUnique?.mockResolvedValue(buildRevision());
      prismaMock.article.update?.mockResolvedValue({ id: '1234' });

      await service.restoreArticleRevision('1234', 'rev-old', 'new-user');

      const updateArg = prismaMock.article.update?.mock.calls[0][0];
      const created = updateArg.data.revisions.create;

      // identity & state fields of the source revision must not be carried over
      expect(created.id).toBeUndefined();
      expect(created.createdAt).toBeUndefined();
      expect(created.publishedAt).toBeUndefined();
      expect(created.archivedAt).toBeUndefined();
      expect(created.articleId).toBeUndefined();

      // the restoring user becomes the author of the new draft
      expect(created.userId).toBe('new-user');

      // content is cloned verbatim
      expect(created.title).toBe('Old title');
      expect(created.lead).toBe('Old lead');
      expect(created.breaking).toBe(true);
      expect(created.imageID).toBe('image-1');
      expect(created.blocks).toEqual([
        { title: { title: 'Old', lead: 'Old' } },
      ]);
      expect(created.authors.createMany.data).toEqual([
        { authorId: 'author-1', role: 'Text', position: 0 },
        { authorId: 'author-2', role: null, position: 1 },
      ]);
      expect(created.socialMediaAuthors.createMany.data).toEqual([
        { authorId: 'sm-author-1' },
      ]);
    });

    it('should archive the currently open draft before creating the restored one', async () => {
      prismaMock.articleRevision.findUnique?.mockResolvedValue(buildRevision());
      prismaMock.article.update?.mockResolvedValue({ id: '1234' });

      await service.restoreArticleRevision('1234', 'rev-old', 'new-user');

      const updateArg = prismaMock.article.update?.mock.calls[0][0];

      expect(updateArg.where).toEqual({ id: '1234' });
      expect(updateArg.data.revisions.updateMany).toEqual({
        where: { archivedAt: null, publishedAt: null },
        data: { archivedAt: expect.any(Date) },
      });
    });

    it('should throw if the revision does not exist', async () => {
      prismaMock.articleRevision.findUnique?.mockResolvedValue(null);

      await expect(
        service.restoreArticleRevision('1234', 'missing', 'new-user')
      ).rejects.toThrow(NotFoundException);

      expect(prismaMock.article.update).not.toHaveBeenCalled();
    });

    it('should throw if the revision belongs to a different article', async () => {
      prismaMock.articleRevision.findUnique?.mockResolvedValue(
        buildRevision({ articleId: 'a-different-article' })
      );

      await expect(
        service.restoreArticleRevision('1234', 'rev-old', 'new-user')
      ).rejects.toThrow(NotFoundException);

      expect(prismaMock.article.update).not.toHaveBeenCalled();
    });
  });

  describe('discard draft', () => {
    it('should archive the draft and revert to the published version', async () => {
      prismaMock.article.findUnique?.mockResolvedValue({ id: '1234' });
      prismaMock.articleRevision.findFirst
        ?.mockResolvedValueOnce({ id: 'draft-1', articleId: '1234' }) // draft
        .mockResolvedValueOnce({ id: 'pub-1', articleId: '1234' }); // fallback

      await service.discardArticleDraft('1234');

      expect(prismaMock.articleRevision.update?.mock.calls[0][0]).toEqual({
        where: { id: 'draft-1' },
        data: { archivedAt: expect.any(Date) },
      });
    });

    it('should throw if the article does not exist', async () => {
      prismaMock.article.findUnique?.mockResolvedValue(null);

      await expect(service.discardArticleDraft('1234')).rejects.toThrow(
        NotFoundException
      );
      expect(prismaMock.articleRevision.update).not.toHaveBeenCalled();
    });

    it('should throw if there is no draft to discard', async () => {
      prismaMock.article.findUnique?.mockResolvedValue({ id: '1234' });
      prismaMock.articleRevision.findFirst?.mockResolvedValueOnce(null); // no draft

      await expect(service.discardArticleDraft('1234')).rejects.toThrow(
        BadRequestException
      );
      expect(prismaMock.articleRevision.update).not.toHaveBeenCalled();
    });

    it('should throw if there is no published version to revert to', async () => {
      prismaMock.article.findUnique?.mockResolvedValue({ id: '1234' });
      prismaMock.articleRevision.findFirst
        ?.mockResolvedValueOnce({ id: 'draft-1', articleId: '1234' }) // draft
        .mockResolvedValueOnce(null); // no fallback

      await expect(service.discardArticleDraft('1234')).rejects.toThrow(
        BadRequestException
      );
      expect(prismaMock.articleRevision.update).not.toHaveBeenCalled();
    });
  });

  describe('duplicate', () => {
    it('copies what the article shows now, not a draft that was discarded', async () => {
      const revisions = [
        {
          id: 'published',
          createdAt: new Date('2022-12-01'),
          publishedAt: new Date('2022-12-01'),
          archivedAt: null,
          title: 'Live',
          properties: [],
          blocks: [],
          authors: [],
          socialMediaAuthors: [],
        },
        {
          id: 'discarded',
          createdAt: new Date('2022-12-02'),
          publishedAt: null,
          archivedAt: new Date('2022-12-03'),
          title: 'Discarded',
          properties: [],
          blocks: [],
          authors: [],
          socialMediaAuthors: [],
        },
      ];
      prismaMock.article.findUnique?.mockImplementation(
        async ({ include }: any) => ({
          id: '1234',
          tags: [],
          revisions: revisions
            .filter(
              revision =>
                include.revisions.where?.archivedAt !== null ||
                revision.archivedAt === null
            )
            .sort((a, b) => +b.createdAt - +a.createdAt)
            .slice(0, include.revisions.take),
        })
      );
      prismaMock.article.create?.mockResolvedValue({ id: '5678' });

      await service.duplicateArticle('1234', '1');

      expect(
        prismaMock.article.create?.mock.calls[0][0].data.revisions.create
      ).toMatchObject({ title: 'Live', archivedAt: null });
    });
  });

  describe('unhappy path', () => {
    it('updateArticle should throw if article can not be found', async () => {
      await expect(async () => {
        await service.updateArticle(
          {
            id: '1234',
            breaking: false,
            disableComments: false,
            hidden: false,
            hideAuthor: false,
            shared: false,
            properties: [],
            socialMediaAuthorIds: [],
            tagIds: [],
            authors: [],
            blocks: [],
          },
          '1234'
        );
      }).rejects.toThrow(NotFoundException);
    });

    it('deleteArticle should throw if article can not be found', async () => {
      await expect(async () => {
        await service.deleteArticle('1234');
      }).rejects.toThrow(NotFoundException);
    });

    it('publishArticle should throw if article can not be found', async () => {
      await expect(async () => {
        await service.publishArticle('1234', new Date());
      }).rejects.toThrow(NotFoundException);
    });

    it('unpublishArticle should throw if article can not be found', async () => {
      await expect(async () => {
        await service.unpublishArticle('1234');
      }).rejects.toThrow(NotFoundException);
    });
  });
});
