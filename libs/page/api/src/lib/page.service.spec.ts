import { NamespacedCacheTestingModule } from '@wepublish/kv-ttl-cache/api/testing';
import {
  PUBLIC_CONTENT_SHARED_NAMESPACES,
  PublicContentCacheInvalidator,
} from '@wepublish/public-content-cache/api';
import { Test, TestingModule } from '@nestjs/testing';
import { PageService } from './page.service';
import { Page, PrismaClient, TaggedPages } from '@prisma/client';
import { PageDataloaderService } from './page-dataloader.service';
import { DateFilterComparison, SortOrder } from '@wepublish/utils/api';
import { PageSort } from './page.model';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { mapBlockUnionMap } from '@wepublish/block-content/api';
import type { Mock } from 'vitest';

vi.mock('@wepublish/block-content/api');

describe('PageService', () => {
  let service: PageService;
  let publicContentCache: {
    invalidate: Mock;
    invalidateDraft: Mock;
    invalidateAt: Mock;
    invalidateNavigations: Mock;
    invalidateArticleLayout: Mock;
  };
  let prismaMock: {
    $queryRaw: Mock;
    page: { [method in keyof PrismaClient['page']]?: Mock };
    pageRevision: {
      [method in keyof PrismaClient['pageRevision']]?: Mock;
    };
  };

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
      page: {
        count: vi.fn(),
        findMany: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        delete: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      pageRevision: {
        updateMany: vi.fn(),
        update: vi.fn(),
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
      },
    };

    publicContentCache = {
      invalidate: vi.fn().mockResolvedValue(undefined),
      invalidateDraft: vi.fn().mockResolvedValue(undefined),
      invalidateAt: vi.fn(),
      invalidateNavigations: vi.fn().mockResolvedValue(undefined),
      invalidateArticleLayout: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      imports: [
        NamespacedCacheTestingModule.forRoot({
          sharedNamespaces: PUBLIC_CONTENT_SHARED_NAMESPACES,
        }),
      ],
      providers: [
        PageService,
        { provide: PrismaClient, useValue: prismaMock },
        {
          provide: PublicContentCacheInvalidator,
          useValue: publicContentCache,
        },
        {
          provide: PageDataloaderService,
          useValue: {
            prime: vi.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<PageService>(PageService);
  });

  it('should query an page by slug', async () => {
    prismaMock.page.findFirst?.mockResolvedValue({});
    await service.getPageBySlug('1234');

    expect(prismaMock.page.findFirst?.mock.calls[0]).toMatchSnapshot();
  });

  it('should query pages based on filter', async () => {
    prismaMock.page.findMany?.mockResolvedValue([]);
    prismaMock.$queryRaw.mockResolvedValue([{ id: '1234' }, { id: '1235' }]);

    await service.getPages({
      filter: {
        tags: ['1234'],
        includeHidden: false,
        title: 'title',
        description: 'description',
        slug: 'slug',
        publicationDateFrom: {
          date: new Date('2025z-01-01'),
          comparison: DateFilterComparison.LowerThan,
        },
        publicationDateTo: {
          date: new Date('2030-01-01'),
          comparison: DateFilterComparison.LowerThan,
        },
        draft: true,
        pending: true,
        published: true,
      },
      sort: PageSort.PublishedAt,
      order: SortOrder.Ascending,
      skip: 5,
      take: 5,
    });

    expect(prismaMock.$queryRaw.mock.calls[0]).toMatchSnapshot();
    expect(prismaMock.page.findMany?.mock.calls[0]).toMatchSnapshot();
    expect(prismaMock.page.count?.mock.calls[0]).toMatchSnapshot();
  });

  it('should query pages on all revisions', async () => {
    prismaMock.page.findMany?.mockResolvedValue([]);
    prismaMock.$queryRaw.mockResolvedValue([]);

    await service.getPages({
      filter: {
        tags: ['1234'],
        includeHidden: false,
        title: 'title',
        description: 'description',
        slug: 'slug',
        publicationDateFrom: {
          date: new Date('2025z-01-01'),
          comparison: DateFilterComparison.LowerThan,
        },
        publicationDateTo: {
          date: new Date('2030-01-01'),
          comparison: DateFilterComparison.LowerThan,
        },
      },
      sort: PageSort.PublishedAt,
      order: SortOrder.Ascending,
      skip: 5,
      take: 5,
    });

    expect(prismaMock.$queryRaw.mock.calls[0]).toMatchSnapshot();
    expect(prismaMock.page.findMany?.mock.calls[0]).toMatchSnapshot();
    expect(prismaMock.page.count?.mock.calls[0]).toMatchSnapshot();
  });

  describe('full text search', () => {
    const isQueryTree = (strings: TemplateStringsArray) =>
      strings.join('').includes('querytree(');

    const searchFinds = (found: { id: string }[], tree: string | null) =>
      prismaMock.$queryRaw.mockImplementation(
        async (strings: TemplateStringsArray) =>
          isQueryTree(strings) ? [{ tree }] : found
      );

    it.each([
      ['only words that must not be in the text', '-Basel', 'T'],
      ['an alternative that must not be in the text', 'Basel or -Zürich', 'T'],
      ['only stop words', 'und der', ''],
      ['nothing to search', '', null],
    ])(
      'finds nothing without scanning the texts for %s',
      async (_name, query, tree) => {
        searchFinds([{ id: 'p' }], tree);

        await expect(service.performPageFullTextSearch(query)).resolves.toEqual(
          []
        );
        expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(1);
        expect(prismaMock.$queryRaw.mock.calls[0][0].join('')).toContain(
          "querytree(websearch_to_tsquery('german', "
        );
        expect(prismaMock.$queryRaw.mock.calls[0].slice(1)).toEqual([query]);
      }
    );

    it('searches when a word must be in the text, also beside one that must not', async () => {
      searchFinds([{ id: 'p' }], "'basel'");

      await expect(
        service.performPageFullTextSearch('Basel -Zürich')
      ).resolves.toEqual(['p']);
      expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(2);
      expect(prismaMock.$queryRaw.mock.calls[1].slice(1)).toEqual([
        'Basel -Zürich',
      ]);
    });
  });

  it('should query pages using cursor based pagination', async () => {
    prismaMock.page.findMany?.mockResolvedValue([]);

    await service.getPages({
      cursorId: '1234',
    });

    expect(prismaMock.page.findMany?.mock.calls[0]).toMatchSnapshot();
    expect(prismaMock.page.count?.mock.calls[0]).toMatchSnapshot();
  });

  it('should return paginated pages', async () => {
    prismaMock.page.findMany?.mockResolvedValue([{ id: '123' }, { id: '321' }]);
    prismaMock.page.count?.mockResolvedValue(1000);

    const result = await service.getPages({
      take: 1,
      skip: 5,
    });

    expect(result).toMatchSnapshot();
  });

  it('should create an page', async () => {
    prismaMock.page.create?.mockResolvedValue({
      id: '1234',
    } as Partial<Page>);

    await service.createPage(
      {
        hidden: false,
        properties: [{ id: '123', key: 'key', value: 'value', public: true }],
        tagIds: ['1234', '12345'],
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

    expect(prismaMock.page.create?.mock.calls[0]).toMatchSnapshot();
    // make sure mapBlockUnionMap is called
    expect((mapBlockUnionMap as Mock).mock.calls[0]).toMatchSnapshot();
  });

  it('should update an page', async () => {
    prismaMock.page.findUnique?.mockResolvedValue({
      id: '123',
      tags: [
        { tagId: '1', pageId: '123' },
        { tagId: '1234', pageId: '123' },
      ] as Array<Partial<TaggedPages>>,
    });

    await service.updatePage(
      {
        id: '123',
        hidden: false,
        properties: [{ id: '123', key: 'key', value: 'value', public: true }],
        tagIds: ['1234', '12345'],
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

    expect(prismaMock.page.findUnique?.mock.calls[0]).toMatchSnapshot();
    expect(prismaMock.page.update?.mock.calls[0]).toMatchSnapshot();
    // make sure mapBlockUnionMap is called
    expect((mapBlockUnionMap as Mock).mock.calls[0]).toMatchSnapshot();
  });

  it('should delete an page', async () => {
    prismaMock.page.findUnique?.mockResolvedValue({});
    await service.deletePage('1234');

    expect(prismaMock.page.delete?.mock.calls[0]).toMatchSnapshot();
  });

  it('should publish a revision', async () => {
    prismaMock.page.findUnique?.mockResolvedValue({
      id: '1234',
      publishedAt: undefined,
      revisions: [
        {
          id: '1234-1234',
        },
      ],
    });

    await service.publishPage('1234', new Date('2025-01-01'));
    expect(prismaMock.page.update?.mock.calls[0]).toMatchSnapshot();
  });

  it('should override the original publication date if the original date is in the future', async () => {
    prismaMock.page.findUnique?.mockResolvedValue({
      id: '1234',
      publishedAt: new Date('2025-01-01'),
      revisions: [
        {
          id: '1234-1234',
        },
      ],
    });

    await service.publishPage('1234', new Date('2026-01-01'));
    expect(prismaMock.page.update?.mock.calls[0]).toMatchSnapshot();
  });

  it('should override the original publication date if older', async () => {
    prismaMock.page.findUnique?.mockResolvedValue({
      id: '1234',
      publishedAt: new Date('2023-01-01'),
      revisions: [
        {
          id: '1234-1234',
        },
      ],
    });

    await service.publishPage('1234', new Date('2022-01-01'));
    expect(prismaMock.page.update?.mock.calls[0]).toMatchSnapshot();
  });

  it('should not override the original publication date if newer', async () => {
    prismaMock.page.findUnique?.mockResolvedValue({
      id: '1234',
      publishedAt: new Date('2022-01-01'),
      revisions: [
        {
          id: '1234-1234',
        },
      ],
    });

    await service.publishPage('1234', new Date('2023-01-01'));
    expect(prismaMock.page.update?.mock.calls[0]).toMatchSnapshot();
  });

  it('should unpublish & archive all pending revisions on publish', async () => {
    prismaMock.page.findUnique?.mockResolvedValue({
      id: '1234',
      revisions: [
        {
          id: '1234-1234',
        },
      ],
    });

    await service.publishPage('1234', new Date('2025-01-01'));
    expect(prismaMock.pageRevision.updateMany?.mock.calls[0]).toMatchSnapshot();
  });

  it('publishes the newest revision that was not thrown away, and keeps it when it is the planned one', async () => {
    prismaMock.page.findUnique?.mockResolvedValue({
      id: '1234',
      revisions: [{ id: 'planned' }],
    });

    await service.publishPage('1234', new Date('2025-01-01'));

    expect(
      prismaMock.page.findUnique?.mock.calls[0][0].include.revisions.where
    ).toEqual({
      OR: [{ archivedAt: null }, { publishedAt: { not: null } }],
    });
    expect(
      prismaMock.pageRevision.updateMany?.mock.calls[0][0].where
    ).toMatchObject({ pageId: '1234', id: { not: 'planned' } });
  });

  it('keeps the newest revision that was not thrown away as the draft after unpublishing', async () => {
    prismaMock.page.findUnique?.mockResolvedValue({ id: '1234' });
    prismaMock.pageRevision.findFirst?.mockResolvedValue({ id: 'kept' });
    prismaMock.page.update?.mockResolvedValue({
      id: '1234',
      revisions: [{ id: 'thrown-away' }],
    });

    await service.unpublishPage('1234');

    expect(prismaMock.pageRevision.findFirst?.mock.calls[0][0]).toEqual({
      where: {
        pageId: '1234',
        OR: [{ archivedAt: null }, { publishedAt: { not: null } }],
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    expect(prismaMock.pageRevision.update).toHaveBeenCalledWith({
      where: { id: 'kept' },
      data: { archivedAt: null },
    });
  });

  it('falls back to the newest revision when every one was thrown away', async () => {
    prismaMock.page.findUnique?.mockResolvedValue({
      id: '1234',
      revisions: [],
    });
    prismaMock.pageRevision.findFirst?.mockResolvedValue({ id: 'newest' });

    await service.publishPage('1234', new Date('2025-01-01'));

    expect(prismaMock.pageRevision.findFirst).toHaveBeenCalledWith({
      where: { pageId: '1234' },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    expect(
      prismaMock.pageRevision.updateMany?.mock.calls[0][0].where
    ).toMatchObject({ id: { not: 'newest' } });
    expect(
      prismaMock.page.update?.mock.calls[0][0].data.revisions.update.where
    ).toEqual({ id: 'newest' });

    prismaMock.pageRevision.findFirst?.mockReset();
    prismaMock.pageRevision.findFirst
      ?.mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'newest' });
    prismaMock.page.update?.mockResolvedValue({ id: '1234', revisions: [] });

    await service.unpublishPage('1234');

    expect(prismaMock.pageRevision.update).toHaveBeenCalledWith({
      where: { id: 'newest' },
      data: { archivedAt: null },
    });
  });

  it('should unpublish an page', async () => {
    prismaMock.page.findUnique?.mockResolvedValue({
      id: '1234',
    });
    prismaMock.pageRevision.findFirst?.mockResolvedValue({
      id: '1234-1234',
    });

    prismaMock.page.update?.mockResolvedValue({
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

    await service.unpublishPage('1234');

    expect(prismaMock.page.update?.mock.calls[0]).toMatchSnapshot();
    expect(prismaMock.pageRevision.update?.mock.calls[0]).toMatchSnapshot();
  });

  describe('version history', () => {
    const buildRevision = (overrides = {}) => ({
      id: 'rev-old',
      pageId: '1234',
      createdAt: new Date('2022-06-01'),
      publishedAt: new Date('2022-06-02'),
      archivedAt: new Date('2022-07-01'),
      userId: 'old-user',
      title: 'Old title',
      description: 'Old description',
      socialMediaTitle: 'Old sm title',
      socialMediaDescription: 'Old sm description',
      imageID: 'image-1',
      socialMediaImageID: 'image-2',
      blocks: [{ title: { title: 'Old', lead: 'Old' } }],
      properties: [{ key: 'key', value: 'value', public: true }],
      ...overrides,
    });

    it('should return a paginated, newest-first slice of revisions', async () => {
      prismaMock.pageRevision.count?.mockResolvedValue(3);
      prismaMock.pageRevision.findMany?.mockResolvedValue([
        { id: 'r1' },
        { id: 'r2' },
      ]);

      const result = await service.getPageRevisions({
        pageId: '1234',
        take: 2,
        skip: 0,
      });

      const findManyArg = prismaMock.pageRevision.findMany?.mock.calls[0][0];
      expect(findManyArg.where).toEqual({ pageId: '1234' });
      expect(findManyArg.orderBy).toEqual({ createdAt: 'desc' });
      expect(result.totalCount).toBe(3);
      expect(result.nodes).toHaveLength(2);
      expect(result.pageInfo.hasNextPage).toBe(false);
    });

    it('should detect a next page by over-fetching one record', async () => {
      prismaMock.pageRevision.count?.mockResolvedValue(5);
      prismaMock.pageRevision.findMany?.mockResolvedValue([
        { id: 'r1' },
        { id: 'r2' },
        { id: 'r3' },
      ]);

      const result = await service.getPageRevisions({
        pageId: '1234',
        take: 2,
        skip: 0,
      });

      expect(result.nodes).toHaveLength(2);
      expect(result.pageInfo.hasNextPage).toBe(true);
      expect(result.pageInfo.endCursor).toBe('r2');
    });

    it('should filter revisions by user when a filter is given', async () => {
      prismaMock.pageRevision.count?.mockResolvedValue(0);
      prismaMock.pageRevision.findMany?.mockResolvedValue([]);

      await service.getPageRevisions({
        pageId: '1234',
        filter: { userId: 'user-1' },
        take: 10,
        skip: 0,
      });

      expect(prismaMock.pageRevision.findMany?.mock.calls[0][0].where).toEqual({
        pageId: '1234',
        userId: 'user-1',
      });
    });

    it('should load a single revision by id (for preview)', async () => {
      prismaMock.pageRevision.findUnique?.mockResolvedValue({ id: 'r1' });

      await service.getRevisionById('r1');

      expect(prismaMock.pageRevision.findUnique?.mock.calls[0][0]).toEqual({
        where: { id: 'r1' },
      });
    });

    it('should restore a revision as a new draft', async () => {
      prismaMock.pageRevision.findUnique?.mockResolvedValue(buildRevision());
      prismaMock.page.update?.mockResolvedValue({ id: '1234' });

      await service.restorePageRevision('1234', 'rev-old', 'new-user');

      expect(prismaMock.pageRevision.findUnique?.mock.calls[0][0]).toEqual({
        where: { id: 'rev-old' },
      });
      expect(prismaMock.page.update?.mock.calls[0]).toMatchSnapshot();
    });

    it('should clone content but reset identity/state on the restored draft', async () => {
      prismaMock.pageRevision.findUnique?.mockResolvedValue(buildRevision());
      prismaMock.page.update?.mockResolvedValue({ id: '1234' });

      await service.restorePageRevision('1234', 'rev-old', 'new-user');

      const updateArg = prismaMock.page.update?.mock.calls[0][0];
      const created = updateArg.data.revisions.create;

      expect(created.id).toBeUndefined();
      expect(created.createdAt).toBeUndefined();
      expect(created.publishedAt).toBeUndefined();
      expect(created.archivedAt).toBeUndefined();
      expect(created.pageId).toBeUndefined();

      expect(created.userId).toBe('new-user');

      expect(created.title).toBe('Old title');
      expect(created.description).toBe('Old description');
      expect(created.imageID).toBe('image-1');
      expect(created.blocks).toEqual([
        { title: { title: 'Old', lead: 'Old' } },
      ]);
    });

    it('should archive the currently open draft before creating the restored one', async () => {
      prismaMock.pageRevision.findUnique?.mockResolvedValue(buildRevision());
      prismaMock.page.update?.mockResolvedValue({ id: '1234' });

      await service.restorePageRevision('1234', 'rev-old', 'new-user');

      const updateArg = prismaMock.page.update?.mock.calls[0][0];

      expect(updateArg.where).toEqual({ id: '1234' });
      expect(updateArg.data.revisions.updateMany).toEqual({
        where: { archivedAt: null, publishedAt: null },
        data: { archivedAt: expect.any(Date) },
      });
    });

    it('should throw if the revision does not exist', async () => {
      prismaMock.pageRevision.findUnique?.mockResolvedValue(null);

      await expect(
        service.restorePageRevision('1234', 'missing', 'new-user')
      ).rejects.toThrow(NotFoundException);

      expect(prismaMock.page.update).not.toHaveBeenCalled();
    });

    it('should throw if the revision belongs to a different page', async () => {
      prismaMock.pageRevision.findUnique?.mockResolvedValue(
        buildRevision({ pageId: 'a-different-page' })
      );

      await expect(
        service.restorePageRevision('1234', 'rev-old', 'new-user')
      ).rejects.toThrow(NotFoundException);

      expect(prismaMock.page.update).not.toHaveBeenCalled();
    });
  });

  describe('discard draft', () => {
    it('should archive the draft and revert to the published version', async () => {
      prismaMock.page.findUnique?.mockResolvedValue({ id: '1234' });
      prismaMock.pageRevision.findFirst
        ?.mockResolvedValueOnce({ id: 'draft-1', pageId: '1234' }) // draft
        .mockResolvedValueOnce({ id: 'pub-1', pageId: '1234' }); // fallback

      await service.discardPageDraft('1234');

      expect(prismaMock.pageRevision.update?.mock.calls[0][0]).toEqual({
        where: { id: 'draft-1' },
        data: { archivedAt: expect.any(Date) },
      });
    });

    it('should throw if the page does not exist', async () => {
      prismaMock.page.findUnique?.mockResolvedValue(null);

      await expect(service.discardPageDraft('1234')).rejects.toThrow(
        NotFoundException
      );
      expect(prismaMock.pageRevision.update).not.toHaveBeenCalled();
    });

    it('should throw if there is no draft to discard', async () => {
      prismaMock.page.findUnique?.mockResolvedValue({ id: '1234' });
      prismaMock.pageRevision.findFirst?.mockResolvedValueOnce(null); // no draft

      await expect(service.discardPageDraft('1234')).rejects.toThrow(
        BadRequestException
      );
      expect(prismaMock.pageRevision.update).not.toHaveBeenCalled();
    });

    it('should throw if there is no published version to revert to', async () => {
      prismaMock.page.findUnique?.mockResolvedValue({ id: '1234' });
      prismaMock.pageRevision.findFirst
        ?.mockResolvedValueOnce({ id: 'draft-1', pageId: '1234' }) // draft
        .mockResolvedValueOnce(null); // no fallback

      await expect(service.discardPageDraft('1234')).rejects.toThrow(
        BadRequestException
      );
      expect(prismaMock.pageRevision.update).not.toHaveBeenCalled();
    });
  });

  describe('hide header and footer', () => {
    it('should store hideHeader and hideFooter separately when creating a page', async () => {
      prismaMock.page.create?.mockResolvedValue({ id: '1234' });

      await service.createPage(
        {
          hidden: false,
          hideHeader: false,
          hideFooter: true,
          properties: [],
          tagIds: [],
          blocks: [],
        },
        '1234'
      );

      expect(prismaMock.page.create?.mock.calls[0][0].data).toMatchObject({
        hideHeader: false,
        hideFooter: true,
      });
    });

    it('should store hideHeader and hideFooter separately when updating a page', async () => {
      prismaMock.page.findUnique?.mockResolvedValue({ id: '123', tags: [] });

      await service.updatePage(
        {
          id: '123',
          hidden: false,
          hideHeader: true,
          hideFooter: false,
          properties: [],
          tagIds: [],
          blocks: [],
        },
        '1234'
      );

      expect(prismaMock.page.update?.mock.calls[0][0].data).toMatchObject({
        hideHeader: true,
        hideFooter: false,
      });
    });

    it('should keep hideHeader and hideFooter when duplicating a page', async () => {
      prismaMock.page.findUnique?.mockResolvedValue({
        id: '1234',
        hidden: false,
        hideHeader: true,
        hideFooter: false,
        tags: [],
        revisions: [
          {
            id: 'rev',
            createdAt: new Date(),
            publishedAt: null,
            pageId: '1234',
            properties: [],
            blocks: [],
          },
        ],
      });
      prismaMock.page.create?.mockResolvedValue({ id: '5678' });

      await service.duplicatePage('1234', '1');

      expect(prismaMock.page.create?.mock.calls[0][0].data).toMatchObject({
        hideHeader: true,
        hideFooter: false,
      });
    });

    it('copies what the page shows now, not a draft that was discarded', async () => {
      const revisions = [
        {
          id: 'published',
          createdAt: new Date('2022-12-01'),
          publishedAt: new Date('2022-12-01'),
          archivedAt: null,
          title: 'Live',
          pageId: '1234',
          properties: [],
          blocks: [],
        },
        {
          id: 'discarded',
          createdAt: new Date('2022-12-02'),
          publishedAt: null,
          archivedAt: new Date('2022-12-03'),
          title: 'Discarded',
          pageId: '1234',
          properties: [],
          blocks: [],
        },
      ];
      prismaMock.page.findUnique?.mockImplementation(
        async ({ include }: any) => ({
          id: '1234',
          hidden: false,
          hideHeader: false,
          hideFooter: false,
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
      prismaMock.page.create?.mockResolvedValue({ id: '5678' });

      await service.duplicatePage('1234', '1');

      expect(
        prismaMock.page.create?.mock.calls[0][0].data.revisions.create
      ).toMatchObject({ title: 'Live', archivedAt: null });
    });
  });

  describe('unhappy path', () => {
    it('updatePage should throw if page can not be found', async () => {
      await expect(async () => {
        await service.updatePage(
          {
            id: '1234',
            hidden: false,
            properties: [],
            tagIds: [],
            blocks: [],
          },
          '1234'
        );
      }).rejects.toThrow(NotFoundException);
    });

    it('deletePage should throw if page can not be found', async () => {
      await expect(async () => {
        await service.deletePage('1234');
      }).rejects.toThrow(NotFoundException);
    });

    it('publishPage should throw if page can not be found', async () => {
      await expect(async () => {
        await service.publishPage('1234', new Date());
      }).rejects.toThrow(NotFoundException);
    });

    it('unpublishPage should throw if page can not be found', async () => {
      await expect(async () => {
        await service.unpublishPage('1234');
      }).rejects.toThrow(NotFoundException);
    });
  });

  it.each([
    ['publishing', () => service.publishPage('1234', new Date('2025-01-01'))],
    ['unpublishing', () => service.unpublishPage('1234')],
    ['deleting', () => service.deletePage('1234')],
  ])('clears cached graphql answers after %s a page', async (_, change) => {
    prismaMock.page.findUnique?.mockResolvedValue({
      id: '1234',
      revisions: [{ id: '1234-1234' }],
    });
    prismaMock.page.update?.mockResolvedValue({ id: '1234', revisions: [] });

    await change();

    expect(publicContentCache.invalidate).toHaveBeenCalledWith('pages');
  });

  it.each([
    ['unpublishing', () => service.unpublishPage('1234')],
    ['deleting', () => service.deletePage('1234')],
  ])(
    'tells the websites to rebuild every article page after %s a page, since articles show its teaser',
    async (_, change) => {
      prismaMock.page.findUnique?.mockResolvedValue({
        id: '1234',
        revisions: [{ id: '1234-1234' }],
      });
      prismaMock.page.update?.mockResolvedValue({ id: '1234', revisions: [] });

      await change();

      expect(publicContentCache.invalidateArticleLayout).toHaveBeenCalled();
    }
  );

  it('leaves the article pages alone after publishing a page', async () => {
    prismaMock.page.findUnique?.mockResolvedValue({
      id: '1234',
      revisions: [{ id: '1234-1234' }],
    });
    prismaMock.page.update?.mockResolvedValue({ id: '1234', revisions: [] });

    await service.publishPage('1234', new Date('2025-01-01'));

    expect(publicContentCache.invalidateArticleLayout).not.toHaveBeenCalled();
  });

  it('schedules a clear for the moment a page goes live', async () => {
    const publishedAt = new Date('2023-01-01T00:00:20.000Z');
    prismaMock.page.findUnique?.mockResolvedValue({
      id: '1234',
      revisions: [{ id: '1234-1234' }],
    });
    prismaMock.page.update?.mockResolvedValue({ id: '1234' });

    await service.publishPage('1234', publishedAt);

    expect(publicContentCache.invalidateAt).toHaveBeenCalledWith(
      publishedAt,
      'pages'
    );
  });

  it('clears cached navigations after deleting a page', async () => {
    prismaMock.page.findUnique?.mockResolvedValue({ id: '1234' });

    await service.deletePage('1234');

    expect(publicContentCache.invalidateNavigations).toHaveBeenCalled();
  });

  it('clears cached answers after updating a published page', async () => {
    prismaMock.page.findUnique?.mockResolvedValue({
      id: '1234',
      publishedAt: new Date('2022-01-01'),
      tags: [],
    });

    await service.updatePage(
      { id: '1234', tagIds: [], blocks: [] } as any,
      '1'
    );

    expect(publicContentCache.invalidate).toHaveBeenCalledWith('pages');
  });

  it.each([
    [
      'creating a page',
      () => service.createPage({ tagIds: [], blocks: [] } as any, '1'),
    ],
    [
      'updating an unpublished page',
      () =>
        service.updatePage({ id: '1234', tagIds: [], blocks: [] } as any, '1'),
    ],
    ['duplicating a page', () => service.duplicatePage('1234', '1')],
    [
      'restoring a page revision',
      () => service.restorePageRevision('1234', 'revision-1', '1'),
    ],
    ['discarding a page draft', () => service.discardPageDraft('1234')],
  ])('clears only cached pages after %s', async (_, change) => {
    prismaMock.page.findUnique?.mockResolvedValue({
      id: '1234',
      publishedAt: null,
      tags: [],
      revisions: [{ id: 'revision-1', properties: [] }],
    });
    prismaMock.page.create?.mockResolvedValue({ id: '1234' });
    prismaMock.page.update?.mockResolvedValue({ id: '1234' });
    prismaMock.pageRevision.findUnique?.mockResolvedValue({
      id: 'revision-1',
      pageId: '1234',
      properties: [],
    });
    prismaMock.pageRevision.findFirst?.mockResolvedValue({ id: 'revision-2' });

    await change();

    expect(publicContentCache.invalidateDraft).toHaveBeenCalledWith('pages');
    expect(publicContentCache.invalidate).not.toHaveBeenCalled();
  });
});
