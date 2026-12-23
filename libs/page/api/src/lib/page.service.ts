import { NamespacedCache } from '@wepublish/kv-ttl-cache/api';
import {
  CONTENT_CACHE_TTL_SECONDS,
  PublicContentCacheInvalidator,
  contentCacheNamespace,
} from '@wepublish/public-content-cache/api';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Page, Prisma, PrismaClient, TaggedPages } from '@prisma/client';
import {
  CreatePageInput,
  PageFilter,
  PageListArgs,
  PageRevisionListArgs,
  PageSort,
  PatchPageInput,
  UpdatePageInput,
} from './page.model';
import { PageDataloaderService } from './page-dataloader.service';
import {
  getMaxTake,
  graphQLSortOrderToPrisma,
  mapDateFilterToPrisma,
  PrimeDataLoader,
  SortOrder,
} from '@wepublish/utils/api';
import {
  applyBlockPatch,
  mapBlockUnionMap,
} from '@wepublish/block-content/api';
import { omit, reject } from 'ramda';

const NOT_THROWN_AWAY = {
  OR: [{ archivedAt: null }, { publishedAt: { not: null } }],
} satisfies Prisma.PageRevisionWhereInput;

const NOT_NULLABLE = [
  'hidden',
  'hideHeader',
  'hideFooter',
  'blocks',
  'tagIds',
  'properties',
] as const satisfies (keyof PatchPageInput)[];

type PageDraft = Pick<
  PatchPageInput,
  'slug' | 'hidden' | 'hideHeader' | 'hideFooter' | 'tagIds'
> &
  Prisma.PageRevisionUncheckedCreateWithoutPageInput;

const newestRevisions = {
  PagesRevisionDraft: { select: { id: true } },
  PagesRevisionPending: { select: { id: true } },
  PagesRevisionPublished: { select: { id: true } },
} as const;

const assertBasedOnNewest = (
  newestId: string | undefined,
  baseRevisionId: string | undefined
) => {
  if (baseRevisionId && baseRevisionId !== newestId) {
    throw new ConflictException(
      `The newest revision is ${newestId}, not ${baseRevisionId}: somebody saved the page in the meantime, or an older revision was read. Read the newest one and repeat the change.`
    );
  }
};

@Injectable()
export class PageService {
  constructor(
    private prisma: PrismaClient,
    private publicContentCache: PublicContentCacheInvalidator,
    private kv: NamespacedCache
  ) {}

  @PrimeDataLoader(PageDataloaderService)
  async getPageBySlug(slug: string) {
    return this.kv.getOrLoadNs(
      contentCacheNamespace('pages'),
      `slug:${slug.toLowerCase()}`,
      () => this.loadPageBySlug(slug),
      CONTENT_CACHE_TTL_SECONDS
    );
  }

  private loadPageBySlug(slug: string) {
    return this.prisma.page.findFirst({
      where: {
        slug: {
          equals: slug,
          mode: 'insensitive',
        },
      },
      orderBy: {
        publishedAt: 'asc', // there might be an unpublished page with the same slug
      },
    });
  }

  @PrimeDataLoader(PageDataloaderService)
  async getPages(args: PageListArgs) {
    return this.kv.getOrLoadNs(
      contentCacheNamespace('pages'),
      `list:${JSON.stringify(args)}`,
      () => this.loadPages(args),
      CONTENT_CACHE_TTL_SECONDS
    );
  }

  private async loadPages({
    filter,
    cursorId,
    sort = PageSort.PublishedAt,
    order = SortOrder.Descending,
    take = 10,
    skip,
  }: PageListArgs) {
    const orderBy = createPageOrder(sort, order);
    const where = createPageFilter(filter ?? {});

    const [totalCount, pages] = await Promise.all([
      this.prisma.page.count({
        where,
        orderBy,
      }),
      this.prisma.page.findMany({
        where,
        skip,
        take: getMaxTake(take) + 1,
        orderBy,
        cursor: cursorId ? { id: cursorId } : undefined,
      }),
    ]);

    const nodes = pages.slice(0, getMaxTake(take));
    const firstPage = nodes[0];
    const lastPage = nodes[nodes.length - 1];

    const hasPreviousPage = Boolean(skip);
    const hasNextPage = pages.length > nodes.length;

    return {
      nodes,
      totalCount,
      pageInfo: {
        hasPreviousPage,
        hasNextPage,
        startCursor: firstPage?.id,
        endCursor: lastPage?.id,
      },
    };
  }

  @PrimeDataLoader(PageDataloaderService)
  async createPage(
    {
      slug,
      hidden,
      hideHeader,
      hideFooter,
      tagIds,
      properties,
      blocks,
      ...revision
    }: CreatePageInput,
    userId: string | null | undefined
  ) {
    const result = await this.prisma.page.create({
      data: {
        slug,
        hidden,
        hideHeader,
        hideFooter,
        tags: {
          createMany: {
            data: tagIds.map(tagId => ({
              tagId,
            })),
            skipDuplicates: true,
          },
        },
        revisions: {
          create: {
            ...revision,
            userId,
            blocks: blocks.map(mapBlockUnionMap) as any[],
            properties: properties as any,
          },
        },
      },
    });
    await this.publicContentCache.invalidateDraft('pages');

    return result;
  }

  @PrimeDataLoader(PageDataloaderService)
  async updatePage(
    { id, blocks, properties, baseRevisionId, ...input }: UpdatePageInput,
    userId: string | null | undefined
  ) {
    const save = async (client: Prisma.TransactionClient) => {
      const page = await client.page.findUnique({
        where: { id },
        include: {
          tags: true,
          ...(baseRevisionId && newestRevisions),
        },
      });

      if (!page) {
        throw new NotFoundException(`Page with id ${id} not found`);
      }

      if (baseRevisionId) {
        assertBasedOnNewest(
          (
            page.PagesRevisionDraft ??
            page.PagesRevisionPending ??
            page.PagesRevisionPublished
          )?.id,
          baseRevisionId
        );
      }

      const result = await this.saveDraft(
        client,
        page,
        {
          ...input,
          blocks: blocks.map(mapBlockUnionMap) as any[],
          properties: properties as any,
        },
        userId
      );

      return { page, result };
    };

    const { page, result } =
      baseRevisionId ?
        await this.prisma.$transaction(async tx => {
          await tx.page.updateMany({
            where: { id },
            data: { modifiedAt: new Date() },
          });

          return save(tx);
        })
      : await save(this.prisma);
    await this.invalidateSavedDraft(page);

    return result;
  }

  @PrimeDataLoader(PageDataloaderService)
  async patchPage(
    { id, ...patch }: PatchPageInput,
    userId: string | null | undefined
  ) {
    const emptied = NOT_NULLABLE.filter(name => patch[name] === null);

    if (emptied.length) {
      throw new BadRequestException(
        `${emptied.join(', ')} must not be null: leave an argument out to keep its value, send [] to empty a list.`
      );
    }

    if (patch.blockPatch && patch.blocks) {
      throw new BadRequestException('Send either blocks or blockPatch.');
    }

    if (patch.blockPatch && !patch.baseRevisionId) {
      throw new BadRequestException(
        'blockPatch needs baseRevisionId: the positions of the blocks only fit the revision they were read from.'
      );
    }

    const { page, result } = await this.prisma.$transaction(async tx => {
      await tx.page.updateMany({
        where: { id },
        data: { modifiedAt: new Date() },
      });

      const page = await tx.page.findUnique({
        where: { id },
        include: {
          tags: true,
          PagesRevisionDraft: { include: { pageRevision: true } },
          PagesRevisionPending: { include: { pageRevision: true } },
          PagesRevisionPublished: { include: { pageRevision: true } },
        },
      });
      const latest =
        page?.PagesRevisionDraft ??
        page?.PagesRevisionPending ??
        page?.PagesRevisionPublished;

      if (!page || !latest) {
        throw new NotFoundException(`Page with id ${id} not found`);
      }

      const { blocks, blockPatch, baseRevisionId, ...given } = patch;
      const { id: newestId } = latest.pageRevision;

      assertBasedOnNewest(newestId, baseRevisionId);

      const content = omit(
        ['id', 'createdAt', 'publishedAt', 'archivedAt', 'userId', 'pageId'],
        latest.pageRevision
      );
      const result = await this.saveDraft(
        tx,
        page,
        {
          ...content,
          ...reject(value => value === undefined, given),
          blocks: (blockPatch ?
            applyBlockPatch(content.blocks, blockPatch)
          : (blocks?.map(mapBlockUnionMap) ?? content.blocks)) as any[],
          properties: (given.properties ?? content.properties) as any,
        },
        userId
      );

      return { page, result };
    });
    await this.invalidateSavedDraft(page);

    return result;
  }

  private saveDraft(
    tx: Prisma.TransactionClient,
    page: Page & { tags: TaggedPages[] },
    { slug, hidden, hideHeader, hideFooter, tagIds, ...revision }: PageDraft,
    userId: string | null | undefined
  ) {
    return tx.page.update({
      where: { id: page.id },
      data: {
        slug,
        hidden,
        hideHeader,
        hideFooter,
        revisions: {
          updateMany: {
            where: {
              publishedAt: null,
              archivedAt: null,
            },
            data: {
              archivedAt: new Date(),
            },
          },
          create: {
            ...revision,
            userId,
          },
        },
        tags: tagIds && {
          deleteMany: {
            tagId: {
              notIn: tagIds,
            },
          },
          createMany: {
            data: tagIds
              .filter(tagId => !page.tags.some(tag => tag.tagId === tagId))
              .map(tagId => ({
                tagId,
              })),
          },
        },
      },
    });
  }

  private async invalidateSavedDraft(page: Page) {
    if (page.publishedAt) {
      await this.publicContentCache.invalidate('pages');
    } else {
      await this.publicContentCache.invalidateDraft('pages');
    }
  }

  async deletePage(id: string) {
    const page = await this.prisma.page.findUnique({
      where: { id },
    });

    if (!page) {
      throw new NotFoundException(`Page with id ${id} not found`);
    }

    const deleted = await this.prisma.page.delete({
      where: {
        id,
      },
    });
    await this.publicContentCache.invalidate('pages');
    await this.publicContentCache.invalidateArticleLayout();
    await this.publicContentCache.invalidateNavigations();

    return deleted;
  }

  private newestRevision(pageId: string) {
    return this.prisma.pageRevision.findFirst({
      where: { pageId },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
  }

  @PrimeDataLoader(PageDataloaderService)
  async publishPage(id: string, publishedAt: Date) {
    const page = await this.prisma.page.findUnique({
      where: { id },
      include: {
        revisions: {
          where: NOT_THROWN_AWAY,
          take: 1,
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });

    const revision =
      page && (page.revisions[0] ?? (await this.newestRevision(id)));

    if (!page || !revision) {
      throw new NotFoundException(`Page with id ${id} not found`);
    }

    // Unpublish existing pending revisions
    await this.prisma.pageRevision.updateMany({
      data: {
        publishedAt: null,
        archivedAt: new Date(),
      },
      where: {
        pageId: id,
        id: { not: revision.id },
        publishedAt: {
          gte: new Date(),
        },
      },
    });

    const pagePublishedAtInTheFuture =
      page.publishedAt && page.publishedAt > new Date();
    const newPublishedAtEarlier =
      page.publishedAt && page.publishedAt > publishedAt;

    const pagePublishedAt =
      pagePublishedAtInTheFuture || newPublishedAtEarlier ? publishedAt : (
        (page.publishedAt ?? publishedAt)
      );

    const published = await this.prisma.page.update({
      where: {
        id,
      },
      data: {
        publishedAt: pagePublishedAt,
        modifiedAt: new Date(),
        revisions: {
          update: {
            where: {
              id: revision.id,
            },
            data: {
              publishedAt,
            },
          },
        },
      },
    });
    await this.publicContentCache.invalidate('pages');
    this.publicContentCache.invalidateAt(publishedAt, 'pages');
    this.publicContentCache.invalidateAt(pagePublishedAt, 'pages');

    return published;
  }

  @PrimeDataLoader(PageDataloaderService)
  async unpublishPage(id: string) {
    const page = await this.prisma.page.findUnique({
      where: { id },
    });

    if (!page) {
      throw new NotFoundException(`Page with id ${id} not found`);
    }

    const kept =
      (await this.prisma.pageRevision.findFirst({
        where: { pageId: id, ...NOT_THROWN_AWAY },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      })) ?? (await this.newestRevision(id));

    const updatedPage = await this.prisma.page.update({
      where: {
        id,
      },
      data: {
        publishedAt: null,
        revisions: {
          updateMany: {
            where: {
              publishedAt: {
                not: null,
              },
            },
            data: {
              publishedAt: null,
              archivedAt: new Date(),
            },
          },
        },
      },
      include: {
        revisions: {
          take: 1,
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });

    if (kept) {
      // Latest revision should not be archived
      await this.prisma.pageRevision.update({
        where: {
          id: kept.id,
        },
        data: {
          archivedAt: null,
        },
      });
    }

    await this.publicContentCache.invalidate('pages');
    await this.publicContentCache.invalidateArticleLayout();

    return updatedPage;
  }

  @PrimeDataLoader(PageDataloaderService)
  async duplicatePage(id: string, userId: string | null | undefined) {
    const page = await this.prisma.page.findUnique({
      where: {
        id,
      },
      include: {
        tags: true,
        revisions: {
          where: { archivedAt: null },
          take: 1,
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });

    if (!page?.revisions?.[0]) {
      throw new NotFoundException(`Page with id ${id} not found`);
    }

    const [
      {
        id: _id,
        createdAt: _createdAt,
        publishedAt: _publishedAt,
        pageId: _pageId,
        properties,
        ...revision
      },
    ] = page.revisions;

    const result = await this.prisma.page.create({
      data: {
        hidden: page.hidden,
        hideHeader: page.hideHeader,
        hideFooter: page.hideFooter,
        tags: {
          createMany: {
            data: page.tags.map(({ tagId }) => ({
              tagId,
            })),
            skipDuplicates: true,
          },
        },
        revisions: {
          create: {
            ...revision,
            userId,
            blocks: revision.blocks ?? [],
            properties: properties as any,
          },
        },
      },
    });
    await this.publicContentCache.invalidateDraft('pages');

    return result;
  }

  /**
   * Discards the current draft and reverts the page to its latest published
   * (or pending) revision. The draft is archived rather than deleted, so it
   * stays available in the version history. Requires a non-draft revision to
   * fall back to, otherwise the page would be left without a `latest`.
   */
  @PrimeDataLoader(PageDataloaderService)
  async discardPageDraft(id: string) {
    const page = await this.prisma.page.findUnique({
      where: { id },
    });

    if (!page) {
      throw new NotFoundException(`Page with id ${id} not found`);
    }

    const draft = await this.prisma.pageRevision.findFirst({
      where: {
        pageId: id,
        publishedAt: null,
        archivedAt: null,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    if (!draft) {
      throw new BadRequestException(
        `Page with id ${id} has no draft to discard`
      );
    }

    const fallback = await this.prisma.pageRevision.findFirst({
      where: {
        pageId: id,
        archivedAt: null,
        publishedAt: {
          not: null,
        },
      },
    });

    if (!fallback) {
      throw new BadRequestException(
        `Cannot discard draft: page ${id} has no published version to revert to`
      );
    }

    await this.prisma.pageRevision.update({
      where: { id: draft.id },
      data: { archivedAt: new Date() },
    });

    await this.publicContentCache.invalidateDraft('pages');

    return page;
  }

  /**
   * Returns a paginated, lightweight slice of a page's revisions for the
   * version history. Loading happens directly against the revisions table (not
   * through the page) so that pages with a long history (e.g. a start page) can
   * be paged through without fetching everything at once.
   */
  async getPageRevisions({
    pageId,
    filter,
    order = SortOrder.Descending,
    take = 10,
    skip,
    cursorId,
  }: PageRevisionListArgs) {
    const where: Prisma.PageRevisionWhereInput = {
      pageId,
      ...(filter?.userId ? { userId: filter.userId } : {}),
    };

    const orderBy = {
      createdAt: graphQLSortOrderToPrisma(order),
    } satisfies Prisma.PageRevisionOrderByWithRelationInput;

    const [totalCount, revisions] = await Promise.all([
      this.prisma.pageRevision.count({ where }),
      this.prisma.pageRevision.findMany({
        where,
        skip,
        take: getMaxTake(take) + 1,
        orderBy,
        cursor: cursorId ? { id: cursorId } : undefined,
      }),
    ]);

    const nodes = revisions.slice(0, getMaxTake(take));
    const firstRevision = nodes[0];
    const lastRevision = nodes[nodes.length - 1];

    return {
      nodes,
      totalCount,
      pageInfo: {
        hasPreviousPage: Boolean(skip),
        hasNextPage: revisions.length > nodes.length,
        startCursor: firstRevision?.id,
        endCursor: lastRevision?.id,
      },
    };
  }

  /**
   * Returns a single revision with all of its content. Used to lazily load the
   * full data of a past version (e.g. for the read-only preview), so the
   * version history list itself can stay lightweight.
   */
  async getRevisionById(id: string) {
    return this.prisma.pageRevision.findUnique({
      where: { id },
    });
  }

  /**
   * Restores an older revision by cloning its content into a brand new draft.
   *
   * This is non-destructive: no historic revision is mutated or deleted. Any
   * currently open (unpublished, non-archived) draft is archived first, exactly
   * like `updatePage` does, so there is at most one draft at a time.
   */
  @PrimeDataLoader(PageDataloaderService)
  async restorePageRevision(
    pageId: string,
    revisionId: string,
    userId: string | null | undefined
  ) {
    const revision = await this.prisma.pageRevision.findUnique({
      where: { id: revisionId },
    });

    if (!revision || revision.pageId !== pageId) {
      throw new NotFoundException(
        `Revision with id ${revisionId} not found for page ${pageId}`
      );
    }

    const {
      id: _id,
      createdAt: _createdAt,
      publishedAt: _publishedAt,
      archivedAt: _archivedAt,
      userId: _userId,
      pageId: _pageId,
      properties,
      ...content
    } = revision;

    const result = await this.prisma.page.update({
      where: { id: pageId },
      data: {
        modifiedAt: new Date(),
        revisions: {
          updateMany: {
            where: {
              archivedAt: null,
              publishedAt: null,
            },
            data: {
              archivedAt: new Date(),
            },
          },
          create: {
            ...content,
            userId,
            blocks: (content.blocks ?? []) as any[],
            properties: properties as any,
          },
        },
      },
    });
    await this.publicContentCache.invalidateDraft('pages');

    return result;
  }

  private async isIndexedSearch(searchQuery: string) {
    const [indexed] = await this.prisma.$queryRaw<
      Array<{ tree: string | null }>
    >`SELECT querytree(websearch_to_tsquery('german', ${searchQuery})) AS tree`;

    return !!indexed?.tree && indexed.tree !== 'T';
  }

  async performPageFullTextSearch(searchQuery: string): Promise<string[]> {
    try {
      if (!(await this.isIndexedSearch(searchQuery))) {
        return [];
      }

      const foundPageIds = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT DISTINCT p.id
        FROM pages p
          JOIN public."pages.revisions" pr
            ON p."id" = pr."pageId"
            AND pr."publishedAt" IS NOT NULL
            AND pr."publishedAt" < NOW()
        WHERE to_tsvector('german', coalesce(pr.title, '')) ||
              to_tsvector('german', coalesce(pr.description, '')) ||
              jsonb_to_tsvector(
                'german',
                jsonb_path_query_array(pr.blocks, 'strict $.**.text'),
                '["string"]'
              ) @@ websearch_to_tsquery('german', ${searchQuery});
      `;

      return foundPageIds.map(item => item.id);
    } catch (error) {
      console.error('Error performing full-text search on pages:', error);
      return [];
    }
  }
}

export const createPageOrder = (
  field: PageSort,
  sortOrder: SortOrder
): Prisma.PageFindManyArgs['orderBy'] => {
  switch (field) {
    case PageSort.CreatedAt:
      return [
        { createdAt: graphQLSortOrderToPrisma(sortOrder) },
        { id: graphQLSortOrderToPrisma(sortOrder) },
      ];

    case PageSort.ModifiedAt:
      return [
        { modifiedAt: graphQLSortOrderToPrisma(sortOrder) },
        { id: graphQLSortOrderToPrisma(sortOrder) },
      ];

    case PageSort.PublishedAt:
      return [
        { publishedAt: graphQLSortOrderToPrisma(sortOrder) },
        { id: graphQLSortOrderToPrisma(sortOrder) },
      ];
  }
};

const createTitleFilter = (
  filter: Partial<PageFilter>
): Prisma.PageWhereInput => {
  if (filter?.title) {
    const titleFilter: Prisma.PageRevisionWhereInput = {
      title: {
        contains: filter.title,
        mode: 'insensitive',
      },
    };

    return {
      PagesRevisionPublished:
        filter?.published ?
          {
            pageRevision: titleFilter,
          }
        : undefined,
      PagesRevisionDraft:
        filter?.draft ?
          {
            pageRevision: titleFilter,
          }
        : undefined,
      PagesRevisionPending:
        filter?.pending ?
          {
            pageRevision: titleFilter,
          }
        : undefined,
      revisions:
        !filter?.draft && !filter?.published && !filter?.pending ?
          {
            some: titleFilter,
          }
        : undefined,
    };
  }
  return {};
};

const createDescriptionFilter = (
  filter: Partial<PageFilter>
): Prisma.PageWhereInput => {
  if (filter?.description) {
    const descriptionFilter: Prisma.PageRevisionWhereInput = {
      description: {
        contains: filter.description,
        mode: 'insensitive',
      },
    };

    return {
      PagesRevisionPublished:
        filter?.published ?
          {
            pageRevision: descriptionFilter,
          }
        : undefined,
      PagesRevisionDraft:
        filter?.draft ?
          {
            pageRevision: descriptionFilter,
          }
        : undefined,
      PagesRevisionPending:
        filter?.pending ?
          {
            pageRevision: descriptionFilter,
          }
        : undefined,
      revisions:
        !filter?.draft && !filter?.published && !filter?.pending ?
          {
            some: descriptionFilter,
          }
        : undefined,
    };
  }

  return {};
};

const createPublicationDateFromFilter = (
  filter: Partial<PageFilter>
): Prisma.PageWhereInput => {
  if (filter?.publicationDateFrom) {
    const { comparison, date } = filter.publicationDateFrom;
    const compare = mapDateFilterToPrisma(comparison);

    return {
      publishedAt: {
        [compare]: date,
      },
    };
  }

  return {};
};

const createPublicationDateToFilter = (
  filter: Partial<PageFilter>
): Prisma.PageWhereInput => {
  if (filter?.publicationDateTo) {
    const { comparison, date } = filter.publicationDateTo;
    const compare = mapDateFilterToPrisma(comparison);

    return {
      publishedAt: {
        [compare]: date,
      },
    };
  }

  return {};
};

const createPublishedFilter = (
  filter: Partial<PageFilter>
): Prisma.PageWhereInput => {
  if (filter?.published != null) {
    return {
      publishedAt:
        filter.published ? { lte: new Date() } : { not: { lte: new Date() } },
    };
  }

  return {};
};

const createDraftFilter = (
  filter: Partial<PageFilter>
): Prisma.PageWhereInput => {
  if (filter?.draft != null) {
    return {
      revisions: {
        some: {
          publishedAt: filter.draft ? null : { not: null },
          archivedAt: null,
        },
      },
    };
  }

  return {};
};

const createPendingFilter = (
  filter: Partial<PageFilter>
): Prisma.PageWhereInput => {
  if (filter?.pending != null) {
    return {
      revisions: {
        some: {
          publishedAt:
            filter.pending ? { gt: new Date() } : { not: { gt: new Date() } },
        },
      },
    };
  }

  return {};
};

const createTagsFilter = (
  filter: Partial<PageFilter>
): Prisma.PageWhereInput => {
  if (filter?.tags?.length) {
    const hasTags = {
      some: {
        tag: {
          id: {
            in: filter.tags,
          },
        },
      },
    } satisfies Prisma.TaggedPagesListRelationFilter;

    return {
      tags: hasTags,
    };
  }

  return {};
};

const createSlugFilter = (
  filter: Partial<PageFilter>
): Prisma.PageWhereInput => {
  if (filter?.slug) {
    return {
      slug: {
        contains: filter.slug,
        mode: 'insensitive',
      },
    };
  }

  return {};
};

const createHiddenFilter = (
  filter: Partial<PageFilter>
): Prisma.PageWhereInput => {
  if (filter?.includeHidden) {
    return {};
  }

  return {
    hidden: false,
  };
};

export const createPageFilter = (
  filter: Partial<PageFilter>
): Prisma.PageWhereInput => ({
  AND: [
    createTitleFilter(filter),
    createPublicationDateFromFilter(filter),
    createPublicationDateToFilter(filter),
    createDescriptionFilter(filter),
    createSlugFilter(filter),
    createTagsFilter(filter),
    createHiddenFilter(filter),
    {
      OR: [
        createPublishedFilter(filter),
        createDraftFilter(filter),
        createPendingFilter(filter),
      ],
    },
  ],
});
