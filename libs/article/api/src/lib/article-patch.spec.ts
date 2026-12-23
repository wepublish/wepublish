import type { Mock } from 'vitest';
import { INestApplication } from '@nestjs/common';
import { GraphQLModule, GraphQLSchemaHost } from '@nestjs/graphql';
import { ApolloDriverConfig } from '@nestjs/apollo';
import { NodeAdapter } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { NamespacedCacheTestingModule } from '@wepublish/kv-ttl-cache/api/testing';
import { AuthSessionType } from '@wepublish/authentication/api';
import { URLAdapter } from '@wepublish/nest-modules';
import { CanCreateArticle } from '@wepublish/permissions';
import { PERMISSIONS_METADATA_KEY } from '@wepublish/permissions/api';
import {
  PUBLIC_CONTENT_SHARED_NAMESPACES,
  PublicContentCacheInvalidator,
} from '@wepublish/public-content-cache/api';
import { SettingDataloaderService } from '@wepublish/settings/api';
import { ArticleTagDataloader } from '@wepublish/tag/api';
import {
  TrackingPixelDataloader,
  TrackingPixelService,
} from '@wepublish/tracking-pixel/api';
import { NodeApolloDriver } from '@wepublish/utils/api';
import { isNonNullType } from 'graphql';
import request from 'supertest';
import { ArticleDataloaderService } from './article-dataloader.service';
import { ArticlePublicationWatcher } from './article-publication.watcher';
import { ArticleRevisionDataloaderService } from './article-revision-dataloader.service';
import { ArticleResolver } from './article.resolver';
import { ArticleService } from './article.service';

const storedBlocks = [
  { type: 'title', title: 'Stored', lead: 'Stored', legacy: true },
  {
    type: 'teaserSlots',
    slots: [{ type: 'manual', teaser: { type: 'article', articleID: 'a2' } }],
    teasers: [{ type: 'article', articleID: 'a2' }],
  },
  { type: 'blockFromTheFuture', anything: { nested: [1, 2] } },
];

const revisionOf = (name: string) => ({
  id: `${name}-revision`,
  articleId: 'a1',
  createdAt: new Date('2022-06-01'),
  publishedAt: new Date('2022-06-02'),
  archivedAt: null,
  userId: 'earlier-user',
  preTitle: `${name} preTitle`,
  title: `${name} title`,
  lead: `${name} lead`,
  seoTitle: `${name} seoTitle`,
  seoDescription: `${name} seoDescription`,
  canonicalUrl: 'https://example.test/stored',
  breaking: true,
  hideAuthor: true,
  socialMediaTitle: `${name} socialMediaTitle`,
  socialMediaDescription: `${name} socialMediaDescription`,
  imageID: 'stored-image',
  socialMediaImageID: 'stored-social-image',
  blocks: storedBlocks,
  properties: [{ key: 'stored', value: 'value', public: false }],
  authors: [
    { revisionId: 'r', authorId: 'author-1', role: 'Text', position: 0 },
    { revisionId: 'r', authorId: 'author-2', role: null, position: 1 },
  ],
  socialMediaAuthors: [{ revisionId: 'r', authorId: 'author-3' }],
});

const articleWith = ({
  draft,
  pending,
  published,
  ...article
}: {
  draft?: string;
  pending?: string;
  published?: string;
  publishedAt?: Date | null;
} = {}) => {
  const view = (name?: string) =>
    name ? { id: `${name}-revision`, articleRevision: revisionOf(name) } : null;

  return {
    id: 'a1',
    slug: 'stored-slug',
    publishedAt: null,
    tags: [
      { articleId: 'a1', tagId: 'tag-1' },
      { articleId: 'a1', tagId: 'tag-2' },
    ],
    ArticleRevisionDraft: view(draft),
    ArticleRevisionPending: view(pending),
    ArticleRevisionPublished: view(published),
    ...article,
  };
};

const everyArgument = {
  id: 'a1',
  preTitle: 'New preTitle',
  title: 'New title',
  lead: 'New lead',
  imageID: 'new-image',
  canonicalUrl: 'https://example.test/new',
  hideAuthor: false,
  breaking: false,
  seoTitle: 'New seoTitle',
  seoDescription: 'New seoDescription',
  socialMediaTitle: 'New socialMediaTitle',
  socialMediaDescription: 'New socialMediaDescription',
  socialMediaImageID: 'new-social-image',
  shared: true,
  paywallId: 'paywall-1',
  hidden: true,
  disableComments: true,
  slug: 'New-Slug',
  likes: 7,
  blocks: [{ title: { title: 'New', lead: 'New' } }],
  tagIds: ['tag-2', 'tag-3'],
  authors: [{ authorId: 'author-9', role: 'Photo' }],
  socialMediaAuthorIds: ['author-8'],
  properties: [{ key: 'new', value: 'value', public: true }],
  baseRevisionId: 'Draft-revision',
};

describe('patchArticle', () => {
  let app: INestApplication;
  let tx: {
    article: { updateMany: Mock; findUnique: Mock; update: Mock };
  };
  let prisma: {
    $transaction: Mock;
    article: { findUnique: Mock; update: Mock };
  };
  let publicContentCache: {
    invalidate: Mock;
    invalidateDraft: Mock;
    invalidateArticlePages: Mock;
  };

  beforeAll(async () => {
    tx = {
      article: { updateMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    };
    prisma = {
      $transaction: vi.fn(async (run: (client: unknown) => unknown) => run(tx)),
      article: { findUnique: vi.fn(), update: vi.fn() },
    };
    publicContentCache = {
      invalidate: vi.fn(),
      invalidateDraft: vi.fn(),
      invalidateArticlePages: vi.fn(),
    };

    const module = await Test.createTestingModule({
      imports: [
        NamespacedCacheTestingModule.forRoot({
          sharedNamespaces: PUBLIC_CONTENT_SHARED_NAMESPACES,
        }),
        GraphQLModule.forRoot<ApolloDriverConfig>({
          driver: NodeApolloDriver,
          autoSchemaFile: true,
          path: '/',
          cache: 'bounded',
          context: ({ req }: { req: object }) => ({
            req: Object.assign(req, {
              user: { type: AuthSessionType.User, user: { id: 'editor-1' } },
            }),
          }),
        }),
      ],
      providers: [
        ArticleResolver,
        ArticleService,
        { provide: PrismaClient, useValue: prisma },
        {
          provide: PublicContentCacheInvalidator,
          useValue: publicContentCache,
        },
        { provide: ArticleDataloaderService, useValue: { prime: vi.fn() } },
        { provide: ArticleRevisionDataloaderService, useValue: {} },
        { provide: ArticlePublicationWatcher, useValue: {} },
        { provide: TrackingPixelService, useValue: {} },
        { provide: TrackingPixelDataloader, useValue: {} },
        { provide: ArticleTagDataloader, useValue: {} },
        { provide: SettingDataloaderService, useValue: {} },
        { provide: URLAdapter, useValue: {} },
      ],
    }).compile();

    app = module.createNestApplication(new NodeAdapter());
    await app.listen(0, '127.0.0.1');
  });

  afterAll(() => app.close());

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.article.findUnique.mockResolvedValue(articleWith());
    prisma.article.update.mockResolvedValue({ id: 'a1' });
    tx.article.findUnique.mockResolvedValue(
      articleWith({ draft: 'Draft', published: 'Published' })
    );
    tx.article.update.mockResolvedValue({ id: 'a1', slug: 'stored-slug' });
  });

  const mutationArguments = (name: string) =>
    app.get(GraphQLSchemaHost).schema.getMutationType()!.getFields()[name].args;

  const call = async (
    mutation: string,
    given: Record<string, unknown>,
    declared = Object.keys(given)
  ) => {
    const args = mutationArguments(mutation).filter(({ name }) =>
      declared.includes(name)
    );
    const { body } = await request(app.getHttpServer())
      .post('/')
      .send({
        query: `mutation (${args.map(({ name, type }) => `$${name}: ${type}`).join(', ')}) {
          ${mutation}(${args.map(({ name }) => `${name}: $${name}`).join(', ')}) { id }
        }`,
        variables: given,
      });

    return body;
  };

  const patch = async (given: Record<string, unknown>, declared?: string[]) => {
    const body = await call('patchArticle', { id: 'a1', ...given }, declared);

    expect(body).toEqual({ data: { patchArticle: { id: 'a1' } } });

    return tx.article.update.mock.calls[0][0].data;
  };

  it('takes every argument of updateArticle, all optional and without a default', () => {
    const args = mutationArguments('patchArticle');

    expect(args.map(({ name }) => name).sort()).toEqual(
      [
        'blockPatch',
        ...mutationArguments('updateArticle').map(({ name }) => name),
      ].sort()
    );
    expect(
      args.filter(({ type }) => isNonNullType(type)).map(({ name }) => name)
    ).toEqual(['id']);
    expect(args.filter(arg => arg.defaultValue !== undefined)).toEqual([]);
  });

  it('reads the authors it keeps in their order', async () => {
    await patch({ title: 'New title' });

    const { include } = tx.article.findUnique.mock.calls[0][0];

    for (const revision of [
      'ArticleRevisionDraft',
      'ArticleRevisionPending',
      'ArticleRevisionPublished',
    ]) {
      expect(include[revision].include.articleRevision.include.authors).toEqual(
        { orderBy: { position: 'asc' } }
      );
    }
  });

  it('keeps everything that is left out', async () => {
    const data = await patch({ title: 'New title' });

    expect(data.revisions.create).toEqual({
      preTitle: 'Draft preTitle',
      title: 'New title',
      lead: 'Draft lead',
      seoTitle: 'Draft seoTitle',
      seoDescription: 'Draft seoDescription',
      canonicalUrl: 'https://example.test/stored',
      breaking: true,
      hideAuthor: true,
      socialMediaTitle: 'Draft socialMediaTitle',
      socialMediaDescription: 'Draft socialMediaDescription',
      imageID: 'stored-image',
      socialMediaImageID: 'stored-social-image',
      blocks: storedBlocks,
      properties: [{ key: 'stored', value: 'value', public: false }],
      userId: 'editor-1',
      authors: {
        createMany: {
          data: [
            { authorId: 'author-1', role: 'Text', position: 0 },
            { authorId: 'author-2', role: null, position: 1 },
          ],
        },
      },
      socialMediaAuthors: { createMany: { data: [{ authorId: 'author-3' }] } },
    });

    const { revisions, ...article } = data;

    expect(Object.values(article).filter(value => value !== undefined)).toEqual(
      []
    );
  });

  it('locks the article and moves modifiedAt before it reads the newest revision', async () => {
    await patch({ title: 'New title' });

    expect(tx.article.updateMany.mock.calls).toEqual([
      [{ where: { id: 'a1' }, data: { modifiedAt: expect.any(Date) } }],
    ]);
    expect(tx.article.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      tx.article.findUnique.mock.invocationCallOrder[0]
    );
  });

  it('treats a declared variable without a value as left out', async () => {
    const data = await patch({ title: 'New title' }, [
      'id',
      'title',
      'lead',
      'blocks',
      'tagIds',
      'hidden',
    ]);

    expect(data.revisions.create.lead).toBe('Draft lead');
    expect(data.revisions.create.blocks).toEqual(storedBlocks);
    expect(data.tags).toBeUndefined();
    expect(data.hidden).toBeUndefined();
  });

  it('empties a nullable value that is explicitly null', async () => {
    const data = await patch({
      lead: null,
      imageID: null,
      slug: null,
      paywallId: null,
    });

    expect(data.revisions.create).toMatchObject({
      title: 'Draft title',
      lead: null,
      imageID: null,
    });
    expect(data).toMatchObject({ slug: null, paywallId: null });
  });

  it('refuses null for every value that cannot be empty', async () => {
    const required = mutationArguments('updateArticle')
      .filter(({ name, type }) => name !== 'id' && isNonNullType(type))
      .map(({ name }) => name);

    expect(required).toContain('tagIds');

    for (const name of [...required, 'likes']) {
      const { errors } = await call('patchArticle', { id: 'a1', [name]: null });

      expect(errors[0].message).toMatch(
        new RegExp(`^${name} must not be null: leave an argument out`)
      );
    }

    expect(tx.article.update).not.toHaveBeenCalled();
  });

  it('replaces the whole list that is given', async () => {
    const data = await patch({
      authors: [{ authorId: 'author-2' }],
      socialMediaAuthorIds: [],
      properties: [],
      tagIds: ['tag-2', 'tag-3'],
      blocks: [{ title: { title: 'New' } }],
    });

    expect(data.revisions.create).toMatchObject({
      title: 'Draft title',
      blocks: [{ type: 'title', title: 'New' }],
      properties: [],
      authors: {
        createMany: {
          data: [{ authorId: 'author-2', role: null, position: 0 }],
        },
      },
      socialMediaAuthors: { createMany: { data: [] } },
    });
    expect(data.tags).toEqual({
      deleteMany: { tagId: { notIn: ['tag-2', 'tag-3'] } },
      createMany: { data: [{ tagId: 'tag-3' }] },
    });
  });

  it('saves the same as updateArticle when every argument is given', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2023-01-01') });

    try {
      await call('patchArticle', everyArgument);
      await call('updateArticle', everyArgument);
    } finally {
      vi.useRealTimers();
    }

    const [[patched], [updated]] = tx.article.update.mock.calls;

    expect(Object.keys(everyArgument).sort()).toEqual(
      mutationArguments('updateArticle')
        .map(({ name }) => name)
        .sort()
    );
    expect(patched).toEqual(updated);
  });

  it.each([
    [{ draft: 'Draft', pending: 'Pending', published: 'Published' }, 'Draft'],
    [{ pending: 'Pending', published: 'Published' }, 'Pending'],
    [{ published: 'Published' }, 'Published'],
  ])('starts from the newest revision of %o', async (revisions, expected) => {
    tx.article.findUnique.mockResolvedValue(articleWith(revisions));

    const data = await patch({ lead: 'New lead' });

    expect(data.revisions.create.title).toBe(`${expected} title`);
  });

  it('archives the earlier draft and publishes nothing', async () => {
    const data = await patch({ title: 'New title' });

    expect(data.revisions.updateMany).toEqual({
      where: { archivedAt: null, publishedAt: null },
      data: { archivedAt: expect.any(Date) },
    });
    expect(data).not.toHaveProperty('publishedAt');
    expect(data.revisions.create).not.toHaveProperty('publishedAt');
  });

  it('clears the caches of a published article and tells the websites', async () => {
    tx.article.findUnique.mockResolvedValue(
      articleWith({
        published: 'Published',
        publishedAt: new Date('2022-06-02'),
      })
    );

    await patch({ slug: 'New-Slug' });

    expect(publicContentCache.invalidate).toHaveBeenCalledWith('articles');
    expect(publicContentCache.invalidateArticlePages).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a1', slug: 'stored-slug' }),
      { id: 'a1', slug: 'stored-slug' }
    );
  });

  it('clears the caches only after the commit', async () => {
    prisma.$transaction.mockImplementationOnce(async run => {
      const result = await run(tx);

      expect(publicContentCache.invalidateDraft).not.toHaveBeenCalled();

      return result;
    });

    await patch({ title: 'New title' });

    expect(publicContentCache.invalidateDraft).toHaveBeenCalledWith('articles');
  });

  it('clears only cached drafts of an unpublished article', async () => {
    await patch({ title: 'New title' });

    expect(publicContentCache.invalidateDraft).toHaveBeenCalledWith('articles');
    expect(publicContentCache.invalidate).not.toHaveBeenCalled();
  });

  it.each([
    ['does not exist', null],
    ['has no revision', articleWith()],
  ])('fails when the article %s', async (_, article) => {
    tx.article.findUnique.mockResolvedValue(article);

    const { errors } = await call('patchArticle', { id: 'a1', title: 'New' });

    expect(errors[0].message).toBe('Article with id a1 not found');
    expect(tx.article.update).not.toHaveBeenCalled();
  });

  it('replaces single blocks and keeps the others as they are stored', async () => {
    const data = await patch({
      baseRevisionId: 'Draft-revision',
      blockPatch: [
        { content: { title: { title: 'New' } } },
        { keep: 1 },
        { keep: 2 },
      ],
    });

    expect(data.revisions.create.blocks).toEqual([
      { type: 'title', title: 'New' },
      storedBlocks[1],
      storedBlocks[2],
    ]);
    expect(data.revisions.create).not.toHaveProperty('baseRevisionId');
    expect(data.revisions.create).not.toHaveProperty('blockPatch');
  });

  it.each([
    [{ blockPatch: [{ keep: 0 }] }, 'blockPatch needs baseRevisionId'],
    [
      {
        baseRevisionId: 'Draft-revision',
        blockPatch: [{ keep: 0 }],
        blocks: [],
      },
      'either blocks or blockPatch',
    ],
    [
      { baseRevisionId: 'Draft-revision', blockPatch: [{ keep: 9 }] },
      'there is no block 9',
    ],
    [
      { baseRevisionId: 'Published-revision', title: 'New' },
      'The newest revision is Draft-revision, not Published-revision',
    ],
  ])('refuses %j', async (given, message) => {
    const { errors } = await call('patchArticle', { id: 'a1', ...given });

    expect(errors[0].message).toContain(message);
    expect(tx.article.update).not.toHaveBeenCalled();
    expect(publicContentCache.invalidateDraft).not.toHaveBeenCalled();
  });

  it('refuses an update based on an older revision before it saves anything', async () => {
    const { errors } = await call('updateArticle', {
      ...everyArgument,
      baseRevisionId: 'Published-revision',
    });

    expect(errors[0].message).toContain(
      'The newest revision is Draft-revision, not Published-revision'
    );
    expect(errors[0].extensions.status).toBe(409);
    expect(tx.article.update).not.toHaveBeenCalled();
    expect(prisma.article.update).not.toHaveBeenCalled();
    expect(publicContentCache.invalidateDraft).not.toHaveBeenCalled();
  });

  it('checks the revision of an update under the same lock as patchArticle', async () => {
    const body = await call('updateArticle', everyArgument);

    expect(body).toEqual({ data: { updateArticle: { id: 'a1' } } });
    expect(tx.article.updateMany.mock.calls).toEqual([
      [{ where: { id: 'a1' }, data: { modifiedAt: expect.any(Date) } }],
    ]);
    expect(tx.article.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      tx.article.findUnique.mock.invocationCallOrder[0]
    );
    expect(tx.article.update).toHaveBeenCalledTimes(1);
  });

  it('replaces whatever is newest when an update names no revision, as before', async () => {
    const body = await call('updateArticle', {
      ...everyArgument,
      baseRevisionId: undefined,
    });

    expect(body).toEqual({ data: { updateArticle: { id: 'a1' } } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.article.findUnique).toHaveBeenCalledWith({
      where: { id: 'a1' },
      include: { tags: true },
    });
    expect(prisma.article.update).toHaveBeenCalledTimes(1);
  });

  it('names every argument that changes the article itself and not the draft', async () => {
    const { revisions, tags, ...article } = await patch(everyArgument);
    const { description } = app
      .get(GraphQLSchemaHost)
      .schema.getMutationType()!
      .getFields()['patchArticle'];

    for (const name of ['tagIds', ...Object.keys(article)]) {
      expect(description).toContain(name);
    }
  });

  it('needs the same permission as updateArticle', () => {
    expect(
      Reflect.getMetadata(
        PERMISSIONS_METADATA_KEY,
        ArticleResolver.prototype.patchArticle
      )
    ).toEqual([CanCreateArticle]);
  });
});
