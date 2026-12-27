import type { Mock } from 'vitest';
import { INestApplication } from '@nestjs/common';
import { GraphQLModule, GraphQLSchemaHost } from '@nestjs/graphql';
import { ApolloDriverConfig } from '@nestjs/apollo';
import { NodeAdapter } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { AuthSessionType } from '@wepublish/authentication/api';
import { NamespacedCacheTestingModule } from '@wepublish/kv-ttl-cache/api/testing';
import { URLAdapter } from '@wepublish/nest-modules';
import { CanCreatePage } from '@wepublish/permissions';
import { PERMISSIONS_METADATA_KEY } from '@wepublish/permissions/api';
import {
  PUBLIC_CONTENT_SHARED_NAMESPACES,
  PublicContentCacheInvalidator,
} from '@wepublish/public-content-cache/api';
import { PageTagDataloader } from '@wepublish/tag/api';
import { NodeApolloDriver } from '@wepublish/utils/api';
import { isNonNullType } from 'graphql';
import request from 'supertest';
import { PageDataloaderService } from './page-dataloader.service';
import { PageRevisionDataloaderService } from './page-revision-dataloader.service';
import { PageResolver } from './page.resolver';
import { PageService } from './page.service';

const storedBlocks = [
  { type: 'title', title: 'Stored', lead: 'Stored', legacy: true },
  {
    type: 'teaserSlots',
    slots: [{ type: 'manual', teaser: { type: 'page', pageID: 'p2' } }],
    teasers: [{ type: 'page', pageID: 'p2' }],
  },
  { type: 'blockFromTheFuture', anything: { nested: [1, 2] } },
];

const revisionOf = (name: string) => ({
  id: `${name}-revision`,
  pageId: 'p1',
  createdAt: new Date('2022-06-01'),
  publishedAt: new Date('2022-06-02'),
  archivedAt: null,
  userId: 'earlier-user',
  title: `${name} title`,
  description: `${name} description`,
  seoTitle: `${name} seoTitle`,
  seoDescription: `${name} seoDescription`,
  socialMediaTitle: `${name} socialMediaTitle`,
  socialMediaDescription: `${name} socialMediaDescription`,
  imageID: 'stored-image',
  socialMediaImageID: 'stored-social-image',
  blocks: storedBlocks,
  properties: [{ key: 'stored', value: 'value', public: false }],
});

const pageWith = ({
  draft,
  pending,
  published,
  publishedAt = null,
}: {
  draft?: string;
  pending?: string;
  published?: string;
  publishedAt?: Date | null;
} = {}) => {
  const view = (name?: string) =>
    name ? { id: `${name}-revision`, pageRevision: revisionOf(name) } : null;

  return {
    id: 'p1',
    slug: 'stored-slug',
    publishedAt,
    tags: [
      { pageId: 'p1', tagId: 'tag-1' },
      { pageId: 'p1', tagId: 'tag-2' },
    ],
    PagesRevisionDraft: view(draft),
    PagesRevisionPending: view(pending),
    PagesRevisionPublished: view(published),
  };
};

const everyArgument = {
  id: 'p1',
  title: 'New title',
  description: 'New description',
  imageID: 'new-image',
  seoTitle: 'New seoTitle',
  seoDescription: 'New seoDescription',
  socialMediaTitle: 'New socialMediaTitle',
  socialMediaDescription: 'New socialMediaDescription',
  socialMediaImageID: 'new-social-image',
  slug: 'New-Slug',
  hidden: true,
  hideHeader: true,
  hideFooter: false,
  blocks: [{ title: { title: 'New', lead: 'New' } }],
  tagIds: ['tag-2', 'tag-3'],
  properties: [{ key: 'new', value: 'value', public: true }],
  baseRevisionId: 'Draft-revision',
};

describe('patchPage', () => {
  let app: INestApplication;
  let tx: {
    page: { updateMany: Mock; findUnique: Mock; update: Mock };
  };
  let prisma: {
    $transaction: Mock;
    page: { findUnique: Mock; update: Mock };
  };
  let publicContentCache: { invalidate: Mock; invalidateDraft: Mock };

  beforeAll(async () => {
    tx = {
      page: { updateMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    };
    prisma = {
      $transaction: vi.fn(async (run: (client: unknown) => unknown) => run(tx)),
      page: { findUnique: vi.fn(), update: vi.fn() },
    };
    publicContentCache = { invalidate: vi.fn(), invalidateDraft: vi.fn() };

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
        PageResolver,
        PageService,
        { provide: PrismaClient, useValue: prisma },
        {
          provide: PublicContentCacheInvalidator,
          useValue: publicContentCache,
        },
        { provide: PageDataloaderService, useValue: { prime: vi.fn() } },
        { provide: PageRevisionDataloaderService, useValue: {} },
        { provide: PageTagDataloader, useValue: {} },
        { provide: URLAdapter, useValue: {} },
      ],
    }).compile();

    app = module.createNestApplication(new NodeAdapter());
    await app.listen(0, '127.0.0.1');
  });

  afterAll(() => app.close());

  beforeEach(() => {
    vi.clearAllMocks();
    prisma.page.findUnique.mockResolvedValue(pageWith());
    prisma.page.update.mockResolvedValue({ id: 'p1' });
    tx.page.findUnique.mockResolvedValue(
      pageWith({ draft: 'Draft', published: 'Published' })
    );
    tx.page.update.mockResolvedValue({ id: 'p1', slug: 'stored-slug' });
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
    const body = await call('patchPage', { id: 'p1', ...given }, declared);

    expect(body).toEqual({ data: { patchPage: { id: 'p1' } } });

    return tx.page.update.mock.calls[0][0].data;
  };

  it('takes every argument of updatePage, all optional and without a default', () => {
    const args = mutationArguments('patchPage');

    expect(args.map(({ name }) => name).sort()).toEqual(
      [
        'blockPatch',
        ...mutationArguments('updatePage').map(({ name }) => name),
      ].sort()
    );
    expect(
      args.filter(({ type }) => isNonNullType(type)).map(({ name }) => name)
    ).toEqual(['id']);
    expect(args.filter(arg => arg.defaultValue !== undefined)).toEqual([]);
  });

  it('keeps everything that is left out', async () => {
    const data = await patch({ title: 'New title' });

    expect(data.revisions.create).toEqual({
      title: 'New title',
      description: 'Draft description',
      seoTitle: 'Draft seoTitle',
      seoDescription: 'Draft seoDescription',
      socialMediaTitle: 'Draft socialMediaTitle',
      socialMediaDescription: 'Draft socialMediaDescription',
      imageID: 'stored-image',
      socialMediaImageID: 'stored-social-image',
      blocks: storedBlocks,
      properties: [{ key: 'stored', value: 'value', public: false }],
      userId: 'editor-1',
    });

    expect(Object.keys(data).filter(name => data[name] !== undefined)).toEqual([
      'revisions',
    ]);
  });

  it('locks the page and moves modifiedAt before it reads the newest revision', async () => {
    await patch({ title: 'New title' });

    expect(tx.page.updateMany.mock.calls).toEqual([
      [{ where: { id: 'p1' }, data: { modifiedAt: expect.any(Date) } }],
    ]);
    expect(tx.page.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      tx.page.findUnique.mock.invocationCallOrder[0]
    );
  });

  it('treats a declared variable without a value as left out', async () => {
    const data = await patch({ title: 'New title' }, [
      'id',
      'title',
      'description',
      'blocks',
      'tagIds',
      'hideHeader',
    ]);

    expect(data.revisions.create.description).toBe('Draft description');
    expect(data.revisions.create.blocks).toEqual(storedBlocks);
    expect(data.tags).toBeUndefined();
    expect(data.hideHeader).toBeUndefined();
  });

  it('empties a nullable value that is explicitly null', async () => {
    const data = await patch({ description: null, imageID: null, slug: null });

    expect(data.revisions.create).toMatchObject({
      title: 'Draft title',
      description: null,
      imageID: null,
    });
    expect(data.slug).toBeNull();
  });

  it('refuses null for every value that cannot be empty', async () => {
    const required = mutationArguments('updatePage')
      .filter(({ name, type }) => name !== 'id' && isNonNullType(type))
      .map(({ name }) => name);

    expect(required).toContain('hideHeader');

    for (const name of required) {
      const { errors } = await call('patchPage', { id: 'p1', [name]: null });

      expect(errors[0].message).toMatch(
        new RegExp(`^${name} must not be null: leave an argument out`)
      );
    }

    expect(tx.page.update).not.toHaveBeenCalled();
  });

  it('replaces the whole list that is given', async () => {
    const data = await patch({
      properties: [],
      tagIds: ['tag-2', 'tag-3'],
      blocks: [{ title: { title: 'New' } }],
    });

    expect(data.revisions.create).toMatchObject({
      title: 'Draft title',
      blocks: [{ type: 'title', title: 'New' }],
      properties: [],
    });
    expect(data.tags).toEqual({
      deleteMany: { tagId: { notIn: ['tag-2', 'tag-3'] } },
      createMany: { data: [{ tagId: 'tag-3' }] },
    });
  });

  it('saves the same as updatePage when every argument is given', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2023-01-01') });

    try {
      await call('patchPage', everyArgument);
      await call('updatePage', everyArgument);
    } finally {
      vi.useRealTimers();
    }

    const [[patched], [updated]] = tx.page.update.mock.calls;

    expect(Object.keys(everyArgument).sort()).toEqual(
      mutationArguments('updatePage')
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
    tx.page.findUnique.mockResolvedValue(pageWith(revisions));

    const data = await patch({ description: 'New description' });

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

  it('clears the caches of a published page', async () => {
    tx.page.findUnique.mockResolvedValue(
      pageWith({ published: 'Published', publishedAt: new Date('2022-06-02') })
    );

    await patch({ title: 'New title' });

    expect(publicContentCache.invalidate).toHaveBeenCalledWith('pages');
  });

  it('clears the caches only after the commit', async () => {
    prisma.$transaction.mockImplementationOnce(async run => {
      const result = await run(tx);

      expect(publicContentCache.invalidateDraft).not.toHaveBeenCalled();

      return result;
    });

    await patch({ title: 'New title' });

    expect(publicContentCache.invalidateDraft).toHaveBeenCalledWith('pages');
  });

  it('clears only cached drafts of an unpublished page', async () => {
    await patch({ title: 'New title' });

    expect(publicContentCache.invalidateDraft).toHaveBeenCalledWith('pages');
    expect(publicContentCache.invalidate).not.toHaveBeenCalled();
  });

  it.each([
    ['does not exist', null],
    ['has no revision', pageWith()],
  ])('fails when the page %s', async (_, page) => {
    tx.page.findUnique.mockResolvedValue(page);

    const { errors } = await call('patchPage', { id: 'p1', title: 'New' });

    expect(errors[0].message).toBe('Page with id p1 not found');
    expect(tx.page.update).not.toHaveBeenCalled();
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
    const { errors } = await call('patchPage', { id: 'p1', ...given });

    expect(errors[0].message).toContain(message);
    expect(tx.page.update).not.toHaveBeenCalled();
    expect(publicContentCache.invalidateDraft).not.toHaveBeenCalled();
  });

  it('refuses an update based on an older revision before it saves anything', async () => {
    const { errors } = await call('updatePage', {
      ...everyArgument,
      baseRevisionId: 'Published-revision',
    });

    expect(errors[0].message).toContain(
      'The newest revision is Draft-revision, not Published-revision'
    );
    expect(errors[0].extensions.status).toBe(409);
    expect(tx.page.update).not.toHaveBeenCalled();
    expect(prisma.page.update).not.toHaveBeenCalled();
    expect(publicContentCache.invalidateDraft).not.toHaveBeenCalled();
  });

  it('checks the revision of an update under the same lock as patchPage', async () => {
    const body = await call('updatePage', everyArgument);

    expect(body).toEqual({ data: { updatePage: { id: 'p1' } } });
    expect(tx.page.updateMany.mock.calls).toEqual([
      [{ where: { id: 'p1' }, data: { modifiedAt: expect.any(Date) } }],
    ]);
    expect(tx.page.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      tx.page.findUnique.mock.invocationCallOrder[0]
    );
    expect(tx.page.update).toHaveBeenCalledTimes(1);
  });

  it('replaces whatever is newest when an update names no revision, as before', async () => {
    const body = await call('updatePage', {
      ...everyArgument,
      baseRevisionId: undefined,
    });

    expect(body).toEqual({ data: { updatePage: { id: 'p1' } } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.page.findUnique).toHaveBeenCalledWith({
      where: { id: 'p1' },
      include: { tags: true },
    });
    expect(prisma.page.update).toHaveBeenCalledTimes(1);
  });

  it('names every argument that changes the page itself and not the draft', async () => {
    const changed = Object.keys(await patch(everyArgument)).filter(
      name => !['revisions', 'tags'].includes(name)
    );
    const { description } = app
      .get(GraphQLSchemaHost)
      .schema.getMutationType()!
      .getFields()['patchPage'];

    for (const name of ['tagIds', ...changed]) {
      expect(description).toContain(name);
    }
  });

  it('needs the same permission as updatePage', () => {
    expect(
      Reflect.getMetadata(
        PERMISSIONS_METADATA_KEY,
        PageResolver.prototype.patchPage
      )
    ).toEqual([CanCreatePage]);
  });
});
