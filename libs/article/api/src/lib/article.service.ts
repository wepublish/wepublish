import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Article, Prisma, PrismaClient, TaggedArticles } from '@prisma/client';
import {
  ArticleFilter,
  ArticleListArgs,
  ArticleRevisionListArgs,
  ArticleSort,
  CreateArticleInput,
  MAX_SITEMAP_ARTICLES,
  PatchArticleInput,
  SitemapArticleListArgs,
  UpdateArticleInput,
} from './article.model';
import { ArticleDataloaderService } from './article-dataloader.service';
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
import { TrackingPixelService } from '@wepublish/tracking-pixel/api';
import { NamespacedCache } from '@wepublish/kv-ttl-cache/api';
import {
  CONTENT_CACHE_TTL_SECONDS,
  PublicContentCacheInvalidator,
  contentCacheNamespace,
} from '@wepublish/public-content-cache/api';
import { omit, reject, uniqBy } from 'ramda';
import { ArticlePublicationWatcher } from './article-publication.watcher';

const NOT_THROWN_AWAY = {
  OR: [{ archivedAt: null }, { publishedAt: { not: null } }],
} satisfies Prisma.ArticleRevisionWhereInput;

export const mapArticleRevisionAuthors = (
  authors: { authorId: string; role?: string | null }[]
): Prisma.ArticleRevisionAuthorCreateManyRevisionInput[] =>
  uniqBy(({ authorId }) => authorId, authors).map(
    ({ authorId, role }, position) => ({
      authorId,
      role: role?.trim() || null,
      position,
    })
  );

const NOT_NULLABLE = [
  'shared',
  'hidden',
  'disableComments',
  'likes',
  'hideAuthor',
  'breaking',
  'blocks',
  'tagIds',
  'authors',
  'socialMediaAuthorIds',
  'properties',
] as const satisfies (keyof PatchArticleInput)[];

const newestRevisions = {
  ArticleRevisionDraft: { select: { id: true } },
  ArticleRevisionPending: { select: { id: true } },
  ArticleRevisionPublished: { select: { id: true } },
} as const;

const assertBasedOnNewest = (
  newestId: string | undefined,
  baseRevisionId: string | undefined
) => {
  if (baseRevisionId && baseRevisionId !== newestId) {
    throw new ConflictException(
      `The newest revision is ${newestId}, not ${baseRevisionId}: somebody saved the article in the meantime, or an older revision was read. Read the newest one and repeat the change.`
    );
  }
};

const revisionWithAuthors = {
  include: {
    articleRevision: {
      include: {
        authors: { orderBy: { position: 'asc' } },
        socialMediaAuthors: true,
      },
    },
  },
} satisfies Prisma.ArticleRevisionDraftDefaultArgs;

type ArticleDraft = Pick<
  PatchArticleInput,
  | 'likes'
  | 'slug'
  | 'shared'
  | 'paywallId'
  | 'hidden'
  | 'disableComments'
  | 'tagIds'
> &
  Omit<
    Prisma.ArticleRevisionUncheckedCreateWithoutArticleInput,
    'authors' | 'socialMediaAuthors'
  > & {
    authors: Parameters<typeof mapArticleRevisionAuthors>[0];
    socialMediaAuthorIds: string[];
  };

@Injectable()
export class ArticleService {
  constructor(
    private prisma: PrismaClient,
    private trackingPixelService: TrackingPixelService,
    private publicContentCache: PublicContentCacheInvalidator,
    private kv: NamespacedCache,
    private publicationWatcher: ArticlePublicationWatcher
  ) {}

  @PrimeDataLoader(ArticleDataloaderService)
  async getArticleBySlug(slug: string) {
    return this.kv.getOrLoadNs(
      contentCacheNamespace('articles'),
      `slug:${slug.toLowerCase()}`,
      () => this.loadArticleBySlug(slug),
      CONTENT_CACHE_TTL_SECONDS
    );
  }

  private loadArticleBySlug(slug: string) {
    return this.prisma.article.findFirst({
      where: {
        slug: slug.toLowerCase(),
      },
      orderBy: {
        publishedAt: 'asc', // there might be an unpublished article with the same slug
      },
    });
  }

  @PrimeDataLoader(ArticleDataloaderService)
  async getArticles(args: ArticleListArgs) {
    if (args.filter?.body) {
      return this.loadArticles(args);
    }

    return this.kv.getOrLoadNs(
      contentCacheNamespace('articles'),
      `list:${JSON.stringify(args)}`,
      () => this.loadArticles(args),
      CONTENT_CACHE_TTL_SECONDS
    );
  }

  /**
   * Published articles with only what a sitemap entry needs.
   */
  async getSitemapArticles({
    publishedFrom,
    publishedTo,
    order = SortOrder.Descending,
    take = MAX_SITEMAP_ARTICLES,
  }: SitemapArticleListArgs) {
    const articles = await this.prisma.article.findMany({
      where: {
        hidden: false,
        publishedAt: { lte: new Date(), gte: publishedFrom, lt: publishedTo },
        ArticleRevisionPublished: { isNot: null },
      },
      orderBy: { publishedAt: graphQLSortOrderToPrisma(order) },
      take: Math.min(take, MAX_SITEMAP_ARTICLES),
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

    return articles.map(({ tags, ArticleRevisionPublished, ...article }) => ({
      ...article,
      tags: tags.map(({ tag }) => tag),
      latest: ArticleRevisionPublished?.articleRevision,
    }));
  }

  private async loadArticles({
    filter,
    cursorId,
    sort = ArticleSort.PublishedAt,
    order = SortOrder.Descending,
    take = 10,
    skip,
  }: ArticleListArgs) {
    if (filter?.body) {
      const found = await this.performFullTextSearch(filter.body);

      filter = {
        ...filter,
        ids:
          filter.ids?.length ?
            filter.ids.filter(id => found.includes(id))
          : found,
      };
    }

    const orderBy = createArticleOrder(sort, order);
    const where = createArticleFilter(filter ?? {});

    const [totalCount, articles] = await Promise.all([
      this.prisma.article.count({
        where,
      }),
      this.prisma.article.findMany({
        where,
        skip,
        take: getMaxTake(take) + 1,
        orderBy,
        cursor: cursorId ? { id: cursorId } : undefined,
      }),
    ]);

    const nodes = articles.slice(0, getMaxTake(take));
    const firstArticle = nodes[0];
    const lastArticle = nodes[nodes.length - 1];

    const hasPreviousPage = Boolean(skip);
    const hasNextPage = articles.length > nodes.length;

    return {
      nodes,
      totalCount,
      pageInfo: {
        hasPreviousPage,
        hasNextPage,
        startCursor: firstArticle?.id,
        endCursor: lastArticle?.id,
      },
    };
  }

  @PrimeDataLoader(ArticleDataloaderService)
  async createArticle(
    {
      slug,
      shared,
      hidden,
      likes,
      disableComments,
      authors,
      socialMediaAuthorIds,
      tagIds,
      properties,
      blocks,
      paywallId,
      ...revision
    }: CreateArticleInput,
    userId: string | null | undefined
  ) {
    const mappedBlocks = blocks.map(mapBlockUnionMap);

    const article = await this.prisma.article.create({
      data: {
        paywallId,
        likes,
        slug: slug && slug.toLowerCase(),
        shared,
        hidden,
        disableComments,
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
            blocks: mappedBlocks as any[],
            properties: properties as any,
            authors: {
              createMany: {
                data: mapArticleRevisionAuthors(authors),
              },
            },
            socialMediaAuthors: {
              createMany: {
                data: socialMediaAuthorIds.map(authorId => ({ authorId })),
              },
            },
          },
        },
      },
    });

    if (!article.peerId) {
      const trackingPixels = await this.trackingPixelService.getArticlePixels(
        article.id
      );
      await this.prisma.articleTrackingPixels.createMany({
        data: trackingPixels,
      });
    }

    await this.publicContentCache.invalidateDraft('articles');

    return article;
  }

  @PrimeDataLoader(ArticleDataloaderService)
  async updateArticle(
    { id, blocks, properties, baseRevisionId, ...input }: UpdateArticleInput,
    userId: string | null | undefined
  ) {
    const save = async (client: Prisma.TransactionClient) => {
      const article = await client.article.findUnique({
        where: { id },
        include: {
          tags: true,
          ...(baseRevisionId && newestRevisions),
        },
      });

      if (!article) {
        throw new NotFoundException(`Article with id ${id} not found`);
      }

      if (baseRevisionId) {
        assertBasedOnNewest(
          (
            article.ArticleRevisionDraft ??
            article.ArticleRevisionPending ??
            article.ArticleRevisionPublished
          )?.id,
          baseRevisionId
        );
      }

      const result = await this.saveDraft(
        client,
        article,
        {
          ...input,
          blocks: blocks.map(mapBlockUnionMap) as any[],
          properties: properties as any,
        },
        userId
      );

      return { article, result };
    };

    const { article, result } =
      baseRevisionId ?
        await this.prisma.$transaction(async tx => {
          await tx.article.updateMany({
            where: { id },
            data: { modifiedAt: new Date() },
          });

          return save(tx);
        })
      : await save(this.prisma);
    await this.invalidateSavedDraft(article, result);

    return result;
  }

  @PrimeDataLoader(ArticleDataloaderService)
  async patchArticle(
    { id, ...patch }: PatchArticleInput,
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

    const { article, result } = await this.prisma.$transaction(async tx => {
      await tx.article.updateMany({
        where: { id },
        data: { modifiedAt: new Date() },
      });

      const article = await tx.article.findUnique({
        where: { id },
        include: {
          tags: true,
          ArticleRevisionDraft: revisionWithAuthors,
          ArticleRevisionPending: revisionWithAuthors,
          ArticleRevisionPublished: revisionWithAuthors,
        },
      });
      const latest =
        article?.ArticleRevisionDraft ??
        article?.ArticleRevisionPending ??
        article?.ArticleRevisionPublished;

      if (!article || !latest) {
        throw new NotFoundException(`Article with id ${id} not found`);
      }

      const { blocks, blockPatch, baseRevisionId, ...given } = patch;
      const { id: newestId } = latest.articleRevision;

      assertBasedOnNewest(newestId, baseRevisionId);

      const { socialMediaAuthors, ...content } = omit(
        ['id', 'createdAt', 'publishedAt', 'archivedAt', 'userId', 'articleId'],
        latest.articleRevision
      );
      const result = await this.saveDraft(
        tx,
        article,
        {
          ...content,
          socialMediaAuthorIds: socialMediaAuthors.map(
            ({ authorId }) => authorId
          ),
          ...reject(value => value === undefined, given),
          blocks: (blockPatch ?
            applyBlockPatch(content.blocks, blockPatch)
          : (blocks?.map(mapBlockUnionMap) ?? content.blocks)) as any[],
          properties: (given.properties ?? content.properties) as any,
        },
        userId
      );

      return { article, result };
    });
    await this.invalidateSavedDraft(article, result);

    return result;
  }

  private saveDraft(
    tx: Prisma.TransactionClient,
    article: Article & { tags: TaggedArticles[] },
    {
      likes,
      slug,
      shared,
      paywallId,
      hidden,
      disableComments,
      authors,
      socialMediaAuthorIds,
      tagIds,
      ...revision
    }: ArticleDraft,
    userId: string | null | undefined
  ) {
    return tx.article.update({
      where: { id: article.id },
      data: {
        likes,
        slug: slug && slug.toLowerCase(),
        paywallId,
        shared,
        hidden,
        disableComments,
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
            ...revision,
            userId,
            authors: {
              createMany: {
                data: mapArticleRevisionAuthors(authors),
              },
            },
            socialMediaAuthors: {
              createMany: {
                data: socialMediaAuthorIds.map(authorId => ({ authorId })),
              },
            },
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
              .filter(tagId => !article.tags.some(tag => tag.tagId === tagId))
              .map(tagId => ({
                tagId,
              })),
          },
        },
      },
    });
  }

  private async invalidateSavedDraft(article: Article, result: Article) {
    if (article.publishedAt) {
      await this.publicContentCache.invalidate('articles');
      await this.publicContentCache.invalidateArticlePages(article, result);
    } else {
      await this.publicContentCache.invalidateDraft('articles');
    }
  }

  async deleteArticle(id: string) {
    const article = await this.prisma.article.findUnique({
      where: { id },
    });

    if (!article) {
      throw new NotFoundException(`Article with id ${id} not found`);
    }

    const deleted = await this.prisma.article.delete({
      where: {
        id,
      },
    });
    await this.publicContentCache.invalidate('articles');
    await this.publicContentCache.invalidateArticlePages(article);
    await this.publicContentCache.invalidateArticleLayout();
    await this.publicContentCache.invalidateNavigations();

    return deleted;
  }

  private newestRevision(articleId: string) {
    return this.prisma.articleRevision.findFirst({
      where: { articleId },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
  }

  @PrimeDataLoader(ArticleDataloaderService)
  async publishArticle(id: string, publishedAt: Date) {
    const article = await this.prisma.article.findUnique({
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
      article && (article.revisions[0] ?? (await this.newestRevision(id)));

    if (!article || !revision) {
      throw new NotFoundException(`Article with id ${id} not found`);
    }

    // Unpublish existing pending revisions
    await this.prisma.articleRevision.updateMany({
      data: {
        publishedAt: null,
        archivedAt: new Date(),
      },
      where: {
        articleId: id,
        id: { not: revision.id },
        publishedAt: {
          gte: new Date(),
        },
      },
    });

    const articlePublishedAtInTheFuture =
      article.publishedAt && article.publishedAt > new Date();
    const newPublishedAtEarlier =
      article.publishedAt && article.publishedAt > publishedAt;

    const articlePublishedAt =
      articlePublishedAtInTheFuture || newPublishedAtEarlier ? publishedAt : (
        (article.publishedAt ?? publishedAt)
      );

    const published = await this.prisma.article.update({
      where: {
        id,
      },
      data: {
        publishedAt: articlePublishedAt,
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
    await this.publicContentCache.invalidate('articles');
    await this.publicContentCache.invalidateArticlePages(article);
    this.publicationWatcher.schedule(publishedAt);
    this.publicationWatcher.schedule(articlePublishedAt);

    return published;
  }

  @PrimeDataLoader(ArticleDataloaderService)
  async unpublishArticle(id: string) {
    const article = await this.prisma.article.findUnique({
      where: { id },
    });

    if (!article) {
      throw new NotFoundException(`Article with id ${id} not found`);
    }

    const kept =
      (await this.prisma.articleRevision.findFirst({
        where: { articleId: id, ...NOT_THROWN_AWAY },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      })) ?? (await this.newestRevision(id));

    const updatedArticle = await this.prisma.article.update({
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
      await this.prisma.articleRevision.update({
        where: {
          id: kept.id,
        },
        data: {
          archivedAt: null,
        },
      });
    }

    await this.publicContentCache.invalidate('articles');
    await this.publicContentCache.invalidateArticlePages(article);
    await this.publicContentCache.invalidateArticleLayout();

    return updatedArticle;
  }

  @PrimeDataLoader(ArticleDataloaderService)
  async duplicateArticle(id: string, userId: string | null | undefined) {
    const article = await this.prisma.article.findUnique({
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
          include: {
            authors: { orderBy: { position: 'asc' } },
            socialMediaAuthors: true,
          },
        },
      },
    });

    if (!article?.revisions?.[0]) {
      throw new NotFoundException(`Article with id ${id} not found`);
    }

    const [
      {
        id: _id,
        createdAt: _createdAt,
        publishedAt: _publishedAt,
        userId: _userId,
        articleId: _articleId,
        properties,
        authors,
        socialMediaAuthors,
        ...revision
      },
    ] = article.revisions;

    const result = await this.prisma.article.create({
      data: {
        paywallId: article.paywallId,
        shared: article.shared,
        hidden: article.hidden,
        disableComments: article.disableComments,
        tags: {
          createMany: {
            data: article.tags.map(({ tagId }) => ({
              tagId,
            })),
            skipDuplicates: true,
          },
        },
        revisions: {
          create: {
            ...revision,
            userId,
            blocks: revision.blocks || [],
            properties: properties as any,
            authors: {
              createMany: {
                data: mapArticleRevisionAuthors(authors),
              },
            },
            socialMediaAuthors: {
              createMany: {
                data: socialMediaAuthors.map(({ authorId }) => ({ authorId })),
              },
            },
          },
        },
      },
    });
    await this.publicContentCache.invalidateDraft('articles');

    return result;
  }

  /**
   * Returns a paginated, lightweight slice of an article's revisions for the
   * version history. Loading happens directly against the revisions table (not
   * through the article) so that articles with a long history (e.g. a start
   * page) can be paged through without fetching everything at once.
   */
  async getArticleRevisions({
    articleId,
    filter,
    order = SortOrder.Descending,
    take = 10,
    skip,
    cursorId,
  }: ArticleRevisionListArgs) {
    const where: Prisma.ArticleRevisionWhereInput = {
      articleId,
      ...(filter?.userId ? { userId: filter.userId } : {}),
    };

    const orderBy = {
      createdAt: graphQLSortOrderToPrisma(order),
    } satisfies Prisma.ArticleRevisionOrderByWithRelationInput;

    const [totalCount, revisions] = await Promise.all([
      this.prisma.articleRevision.count({ where }),
      this.prisma.articleRevision.findMany({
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
    return this.prisma.articleRevision.findUnique({
      where: { id },
    });
  }

  /**
   * Restores an older revision by cloning its content into a brand new draft.
   *
   * This is non-destructive: no historic revision is mutated or deleted. Any
   * currently open (unpublished, non-archived) draft is archived first, exactly
   * like `updateArticle` does, so there is at most one draft at a time.
   */
  @PrimeDataLoader(ArticleDataloaderService)
  async restoreArticleRevision(
    articleId: string,
    revisionId: string,
    userId: string | null | undefined
  ) {
    const revision = await this.prisma.articleRevision.findUnique({
      where: { id: revisionId },
      include: {
        authors: { orderBy: { position: 'asc' } },
        socialMediaAuthors: true,
      },
    });

    if (!revision || revision.articleId !== articleId) {
      throw new NotFoundException(
        `Revision with id ${revisionId} not found for article ${articleId}`
      );
    }

    const {
      id: _id,
      createdAt: _createdAt,
      publishedAt: _publishedAt,
      archivedAt: _archivedAt,
      userId: _userId,
      articleId: _articleId,
      properties,
      authors,
      socialMediaAuthors,
      ...content
    } = revision;

    const result = await this.prisma.article.update({
      where: { id: articleId },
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
            authors: {
              createMany: {
                data: mapArticleRevisionAuthors(authors),
              },
            },
            socialMediaAuthors: {
              createMany: {
                data: socialMediaAuthors.map(({ authorId }) => ({ authorId })),
              },
            },
          },
        },
      },
    });
    await this.publicContentCache.invalidateDraft('articles');

    return result;
  }

  /**
   * Discards the current draft and reverts the article to its latest published
   * (or pending) revision. The draft is archived rather than deleted, so it
   * stays available in the version history. Requires a non-draft revision to
   * fall back to, otherwise the article would be left without a `latest`.
   */
  @PrimeDataLoader(ArticleDataloaderService)
  async discardArticleDraft(id: string) {
    const article = await this.prisma.article.findUnique({
      where: { id },
    });

    if (!article) {
      throw new NotFoundException(`Article with id ${id} not found`);
    }

    const draft = await this.prisma.articleRevision.findFirst({
      where: {
        articleId: id,
        publishedAt: null,
        archivedAt: null,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    if (!draft) {
      throw new BadRequestException(
        `Article with id ${id} has no draft to discard`
      );
    }

    const fallback = await this.prisma.articleRevision.findFirst({
      where: {
        articleId: id,
        archivedAt: null,
        publishedAt: {
          not: null,
        },
      },
    });

    if (!fallback) {
      throw new BadRequestException(
        `Cannot discard draft: article ${id} has no published version to revert to`
      );
    }

    await this.prisma.articleRevision.update({
      where: { id: draft.id },
      data: { archivedAt: new Date() },
    });

    await this.publicContentCache.invalidateDraft('articles');

    return article;
  }

  @PrimeDataLoader(ArticleDataloaderService)
  async likeArticle(id: string) {
    const article = await this.prisma.article.update({
      where: {
        id,
      },
      data: {
        likes: {
          increment: 1,
        },
      },
    });
    await this.forgetArticle(id, article?.slug);

    return article;
  }

  @PrimeDataLoader(ArticleDataloaderService)
  async dislikeArticle(id: string) {
    const article = await this.prisma.article.findUnique({
      where: {
        id,
      },
    });

    if (!article?.likes) {
      return article;
    }

    const disliked = await this.prisma.article.update({
      where: {
        id,
      },
      data: {
        likes: {
          decrement: 1,
        },
      },
    });
    await this.forgetArticle(id, disliked?.slug);

    return disliked;
  }

  private async forgetArticle(id: string, slug?: string | null) {
    await Promise.all([
      this.kv.delNs(contentCacheNamespace('articles'), `id:${id}`),
      slug ?
        this.kv.delNs(
          contentCacheNamespace('articles'),
          `slug:${slug.toLowerCase()}`
        )
      : undefined,
    ]);
  }

  private async isIndexedSearch(searchQuery: string) {
    const [indexed] = await this.prisma.$queryRaw<
      Array<{ tree: string | null }>
    >`SELECT querytree(websearch_to_tsquery('german', ${searchQuery})) AS tree`;

    return !!indexed?.tree && indexed.tree !== 'T';
  }

  async performFullTextSearch(searchQuery: string): Promise<string[]> {
    try {
      if (!(await this.isIndexedSearch(searchQuery))) {
        return [];
      }

      const foundArticleIds = await this.prisma.$queryRaw<
        Array<{ id: string }>
      >`
        SELECT DISTINCT a.id
        FROM articles a
          JOIN public."articles.revisions" ar
            ON a."id" = ar."articleId"
            AND ar."publishedAt" IS NOT NULL
            AND ar."publishedAt" < NOW()
        WHERE to_tsvector('german', coalesce(ar.title, '')) ||
              to_tsvector('german', coalesce(ar."preTitle", '')) ||
              to_tsvector('german', coalesce(ar.lead, '')) ||
              jsonb_to_tsvector(
                'german',
                jsonb_path_query_array(ar.blocks, 'strict $.**.richText'),
                '["string"]'
              ) @@ websearch_to_tsquery('german', ${searchQuery});
      `;

      return foundArticleIds.map(item => item.id);
    } catch (error) {
      console.error('Error performing full-text search:', error);
      return [];
    }
  }
}

export const createArticleOrder = (
  field: ArticleSort,
  sortOrder: SortOrder
): Prisma.ArticleFindManyArgs['orderBy'] => {
  switch (field) {
    case ArticleSort.CreatedAt:
      return [
        { createdAt: graphQLSortOrderToPrisma(sortOrder) },
        { id: graphQLSortOrderToPrisma(sortOrder) },
      ];

    case ArticleSort.ModifiedAt:
      return [
        { modifiedAt: graphQLSortOrderToPrisma(sortOrder) },
        { id: graphQLSortOrderToPrisma(sortOrder) },
      ];

    case ArticleSort.PublishedAt:
      return [
        { publishedAt: graphQLSortOrderToPrisma(sortOrder) },
        { id: graphQLSortOrderToPrisma(sortOrder) },
      ];
  }
};

const createIdsFilter = (
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
  if (filter?.ids) {
    return {
      id: {
        in: filter.ids,
      },
    };
  }

  return {};
};

const createTitleFilter = (
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
  if (filter?.title) {
    const titleFilter: Prisma.ArticleRevisionWhereInput = {
      title: {
        contains: filter.title,
        mode: 'insensitive',
      },
    };

    return {
      ArticleRevisionPublished:
        filter?.published ?
          {
            articleRevision: titleFilter,
          }
        : undefined,
      ArticleRevisionDraft:
        filter?.draft ?
          {
            articleRevision: titleFilter,
          }
        : undefined,
      ArticleRevisionPending:
        filter?.pending ?
          {
            articleRevision: titleFilter,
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

const createPreTitleFilter = (
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
  if (filter?.preTitle) {
    const preTitleFilter: Prisma.ArticleRevisionWhereInput = {
      preTitle: {
        contains: filter.preTitle,
        mode: 'insensitive',
      },
    };

    return {
      ArticleRevisionPublished:
        filter?.published ?
          {
            articleRevision: preTitleFilter,
          }
        : undefined,
      ArticleRevisionDraft:
        filter?.draft ?
          {
            articleRevision: preTitleFilter,
          }
        : undefined,
      ArticleRevisionPending:
        filter?.pending ?
          {
            articleRevision: preTitleFilter,
          }
        : undefined,
      revisions:
        !filter?.draft && !filter?.published && !filter?.pending ?
          {
            some: preTitleFilter,
          }
        : undefined,
    };
  }

  return {};
};

const createLeadFilter = (
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
  if (filter?.lead) {
    const leadFilter: Prisma.ArticleRevisionWhereInput = {
      lead: {
        contains: filter.lead,
        mode: 'insensitive',
      },
    };

    return {
      ArticleRevisionPublished:
        filter?.published ?
          {
            articleRevision: leadFilter,
          }
        : undefined,
      ArticleRevisionDraft:
        filter?.draft ?
          {
            articleRevision: leadFilter,
          }
        : undefined,
      ArticleRevisionPending:
        filter?.pending ?
          {
            articleRevision: leadFilter,
          }
        : undefined,
      revisions:
        !filter?.draft && !filter?.published && !filter?.pending ?
          {
            some: leadFilter,
          }
        : undefined,
    };
  }

  return {};
};

const createPublicationDateFromFilter = (
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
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
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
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
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
  if (filter?.published != null) {
    return {
      publishedAt:
        filter.published ? { lte: new Date() } : { not: { lte: new Date() } },
    };
  }

  return {};
};

const createDraftFilter = (
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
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
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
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

const createSharedFilter = (
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
  if (filter?.shared != null) {
    return {
      shared: filter.shared,
    };
  }

  return {};
};

const createTagsFilter = (
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
  if (filter?.tags?.length) {
    const hasTags = {
      some: {
        tagId: {
          in: filter.tags,
        },
      },
    } satisfies Prisma.TaggedArticlesListRelationFilter;

    return {
      tags: hasTags,
    };
  }

  return {};
};

const createAllTagsInFilter = (
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
  if (filter?.allTagsIn?.length) {
    return {
      AND: filter.allTagsIn.map(tagId => ({
        tags: {
          some: {
            tagId,
          },
        },
      })),
    };
  }

  return {};
};

const createTagsNotInFilter = (
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
  if (filter?.tagsNotIn?.length) {
    const hasNotTags = {
      none: {
        tagId: {
          in: filter.tagsNotIn,
        },
      },
    } satisfies Prisma.TaggedArticlesListRelationFilter;

    return {
      tags: hasNotTags,
    };
  }

  return {};
};

const createAuthorFilter = (
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
  if (filter?.authors) {
    const authorFilter: Prisma.ArticleRevisionWhereInput = {
      authors: {
        some: {
          authorId: {
            in: filter.authors,
          },
        },
      },
    };

    return {
      ArticleRevisionPublished:
        filter?.published ?
          {
            articleRevision: authorFilter,
          }
        : undefined,
      ArticleRevisionDraft:
        filter?.draft ?
          {
            articleRevision: authorFilter,
          }
        : undefined,
      ArticleRevisionPending:
        filter?.pending ?
          {
            articleRevision: authorFilter,
          }
        : undefined,
      revisions:
        !filter?.draft && !filter?.published && !filter?.pending ?
          {
            some: authorFilter,
          }
        : undefined,
    };
  }

  return {};
};

const createHiddenFilter = (
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
  if (filter?.includeHidden) {
    return {};
  }

  return {
    hidden: false,
  };
};

const createExcludeHideAuthorFilter = (
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
  if (filter?.excludeHideAuthor) {
    const hideAuthorFilter: Prisma.ArticleRevisionWhereInput = {
      hideAuthor: false,
    };

    return {
      ArticleRevisionPublished:
        filter?.published ?
          {
            articleRevision: hideAuthorFilter,
          }
        : undefined,
      ArticleRevisionDraft:
        filter?.draft ?
          {
            articleRevision: hideAuthorFilter,
          }
        : undefined,
      ArticleRevisionPending:
        filter?.pending ?
          {
            articleRevision: hideAuthorFilter,
          }
        : undefined,
      revisions:
        !filter?.draft && !filter?.published && !filter?.pending ?
          {
            some: hideAuthorFilter,
          }
        : undefined,
    };
  }

  return {};
};

const createPeerIdFilter = (
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
  if (filter?.peerId) {
    return {
      peerId: filter.peerId,
    };
  }

  return {};
};

const createExcludeIdsFilter = (
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
  if (filter?.excludeIds) {
    return {
      id: {
        notIn: filter.excludeIds,
      },
    };
  }

  return {};
};

const isEmptyWhere = (where: Prisma.ArticleWhereInput) =>
  Object.keys(where).length === 0;

export const createArticleFilter = (
  filter: Partial<ArticleFilter>
): Prisma.ArticleWhereInput => {
  const andClauses = [
    createIdsFilter(filter),
    createTitleFilter(filter),
    createPreTitleFilter(filter),
    createPublicationDateFromFilter(filter),
    createPublicationDateToFilter(filter),
    createLeadFilter(filter),
    createSharedFilter(filter),
    createTagsFilter(filter),
    createAllTagsInFilter(filter),
    createTagsNotInFilter(filter),
    createAuthorFilter(filter),
    createHiddenFilter(filter),
    createExcludeHideAuthorFilter(filter),
    createPeerIdFilter(filter),
    createExcludeIdsFilter(filter),
  ].filter(c => !isEmptyWhere(c));

  const orClauses = [
    createPublishedFilter(filter),
    createDraftFilter(filter),
    createPendingFilter(filter),
  ].filter(c => !isEmptyWhere(c));

  if (orClauses.length > 0) {
    andClauses.push({ OR: orClauses });
  }

  return andClauses.length > 0 ? { AND: andClauses } : {};
};
