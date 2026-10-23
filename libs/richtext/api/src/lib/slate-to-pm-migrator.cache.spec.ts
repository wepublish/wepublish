import { type DistributedClaims } from '@wepublish/dragonfly/api';
import { type NamespaceResets } from '@wepublish/kv-ttl-cache/api';
import { SlateToPmMigrator } from './slate-to-pm-migrator';

type Reset = [string, ...unknown[]];

const slate = [{ type: 'paragraph', children: [{ text: 'Hi' }] }];
const buggyDoc = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text' }] }],
};

const setup = ({
  rows = [] as unknown[],
  raw = async (_sql: string): Promise<unknown[]> => [],
} = {}) => {
  const model = () => ({
    findMany: vi.fn().mockResolvedValue(rows),
    update: vi.fn().mockResolvedValue({}),
  });
  const prisma = {
    author: model(),
    commentsRevisions: model(),
    peerProfile: model(),
    peer: model(),
    poll: model(),
    tag: model(),
    memberPlan: model(),
    paywall: model(),
    articleRevision: model(),
    pageRevision: model(),
    $queryRaw: vi.fn().mockResolvedValue(rows),
    $queryRawUnsafe: vi.fn(raw),
    $executeRawUnsafe: vi.fn().mockResolvedValue(1),
  };
  const scheduler = { deleteCronJob: vi.fn() };
  const claims = {
    claim: vi.fn().mockResolvedValue('claimed'),
  } satisfies Pick<DistributedClaims, 'claim'>;
  const namespaceResets = {
    reset: vi.fn().mockResolvedValue(undefined),
  } satisfies Pick<NamespaceResets, 'reset'>;
  const publicContentCache = {
    invalidate: vi.fn().mockResolvedValue(undefined),
    invalidateComments: vi.fn().mockResolvedValue(undefined),
    invalidateArticleLayout: vi.fn().mockResolvedValue(undefined),
  };
  const migrator = new SlateToPmMigrator(
    prisma as any,
    scheduler as any,
    claims as unknown as DistributedClaims,
    namespaceResets as unknown as NamespaceResets,
    publicContentCache as any
  );

  const resets = (): Reset[] => [
    ...publicContentCache.invalidate.mock.calls.map((args): Reset => [
      'invalidate',
      ...args,
    ]),
    ...publicContentCache.invalidateComments.mock.calls.map((args): Reset => [
      'invalidateComments',
      ...args,
    ]),
    ...publicContentCache.invalidateArticleLayout.mock.calls.map(
      (args): Reset => ['invalidateArticleLayout', ...args]
    ),
    ...namespaceResets.reset.mock.calls.map((args): Reset => [
      'reset',
      ...args,
    ]),
  ];

  return { migrator, prisma, resets };
};

const ARTICLES: Reset[] = [
  ['invalidate', 'articles'],
  ['invalidateArticleLayout'],
];
const PAGES: Reset[] = [['invalidate', 'pages']];

const MIGRATIONS: Array<[keyof SlateToPmMigrator, Reset[]]> = [
  ['migrateAuthors', [['invalidate', 'authors']]],
  ['migrateComments', [['invalidateComments', true]]],
  ['migratePeerProfiles', [['reset', 'peer-profile']]],
  ['migratePeers', [['reset', 'peering:remote-profiles']]],
  ['migratePolls', [['invalidate', 'polls']]],
  ['migrateTags', [['invalidate', 'articles']]],
  [
    'migrateMemberPlans',
    [
      ['invalidate', 'paywalls'],
      ['reset', 'member-plans'],
    ],
  ],
  ['migratePaywalls', [['invalidate', 'paywalls']]],
  ['migrateArticles', ARTICLES],
  ['migratePages', PAGES],
];

const run = (migrator: SlateToPmMigrator, method: keyof SlateToPmMigrator) =>
  (migrator[method] as () => Promise<void>).call(migrator);

describe('SlateToPmMigrator and events', () => {
  it('has no events job, as the old events table is gone', () => {
    expect('migrateEvents' in SlateToPmMigrator.prototype).toBe(false);
  });

  it('never re-migrates a column of the old events table', () => {
    expect(
      (
        SlateToPmMigrator as unknown as {
          BUGGY_ENTITY_COLUMNS: Array<{ table: string }>;
        }
      ).BUGGY_ENTITY_COLUMNS.map(({ table }) => table)
    ).not.toContain('events');
  });
});

describe('SlateToPmMigrator caches', () => {
  it.each(MIGRATIONS)(
    'retires the caches showing the content once after %s rewrote rows',
    async (method, expected) => {
      const { migrator, resets } = setup({
        rows: [
          { id: 'row-1', blocks: [] },
          { id: 'row-2', blocks: [] },
        ],
      });

      await run(migrator, method);

      expect(resets()).toEqual(expected);
    }
  );

  it.each(MIGRATIONS)(
    'leaves every cache alone when %s found nothing to migrate',
    async method => {
      const { migrator, resets } = setup();

      await run(migrator, method);

      expect(resets()).toEqual([]);
    }
  );

  describe('re-migrations of revisions', () => {
    const buggyRevision = {
      id: 'revision-1',
      blocks: [{ type: 'richText', richText: buggyDoc, slateRichText: slate }],
    };
    const cleanRevision = {
      id: 'revision-2',
      blocks: [{ type: 'title', title: 'Clean' }],
    };

    it.each<[keyof SlateToPmMigrator, Reset[]]>([
      ['remigrateBuggyArticles', ARTICLES],
      ['remigrateUnmigratedArticles', ARTICLES],
      ['remigrateBuggyPages', PAGES],
      ['remigrateUnmigratedPages', PAGES],
    ])(
      'retires the caches after %s rewrote a revision',
      async (method, expected) => {
        const { migrator, prisma, resets } = setup({
          raw: async () => [buggyRevision, cleanRevision],
        });

        await run(migrator, method);

        expect(prisma.$executeRawUnsafe).toHaveBeenCalledTimes(1);
        expect(resets()).toEqual(expected);
      }
    );

    it.each<keyof SlateToPmMigrator>([
      'remigrateBuggyArticles',
      'remigrateUnmigratedArticles',
      'remigrateBuggyPages',
      'remigrateUnmigratedPages',
    ])('leaves every cache alone when %s changed no revision', async method => {
      const { migrator, prisma, resets } = setup({
        raw: async () => [cleanRevision],
      });

      await run(migrator, method);

      expect(prisma.$executeRawUnsafe).not.toHaveBeenCalled();
      expect(resets()).toEqual([]);
    });
  });

  describe('re-migration of entities', () => {
    const buggyEntityIn =
      (...tables: string[]) =>
      async (sql: string) =>
        tables.some(table => sql.includes(`FROM "${table}"`)) ?
          [{ id: 'row-1', src: slate, tgt: buggyDoc }]
        : [];

    it('retires only the caches of the tables it rewrote, once each', async () => {
      const { migrator, prisma, resets } = setup({
        raw: buggyEntityIn('authors', 'member.plans', 'paywalls'),
      });

      await migrator.remigrateBuggyEntities();

      expect(prisma.$executeRawUnsafe).toHaveBeenCalledTimes(7);
      expect(resets()).toEqual([
        ['invalidate', 'authors'],
        ['invalidate', 'paywalls'],
        ['invalidate', 'paywalls'],
        ['reset', 'member-plans'],
      ]);
    });

    it.each<[string, Reset[]]>([
      ['comments.revisions', [['invalidateComments', true]]],
      ['peerProfiles', [['reset', 'peer-profile']]],
      ['peers', [['reset', 'peering:remote-profiles']]],
      ['polls', [['invalidate', 'polls']]],
      ['tags', [['invalidate', 'articles']]],
    ])(
      'retires the caches showing %s after rewriting it',
      async (table, expected) => {
        const { migrator, resets } = setup({ raw: buggyEntityIn(table) });

        await migrator.remigrateBuggyEntities();

        expect(resets()).toEqual(expected);
      }
    );

    it('leaves every cache alone when no entity changed', async () => {
      const { migrator, resets } = setup({
        raw: async () => [
          {
            id: 'row-1',
            src: slate,
            tgt: new SlateToPmMigrator(
              undefined as any,
              undefined as any,
              undefined as any,
              undefined as any,
              undefined as any
            ).migrate(slate),
          },
        ],
      });

      await migrator.remigrateBuggyEntities();

      expect(resets()).toEqual([]);
    });
  });
});
