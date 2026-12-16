/**
 * Banners became announcement rules (migration 20261125090000). This spec
 * tries to break that: it writes banners the way master stored them into a
 * real database, runs the real migration, and checks that every reader still
 * gets the banner master's `primaryBanner` chose for them, with every field.
 *
 * The oracle is master's selection (`BannerService.loadPrimaryBanner`),
 * restated over plain rows. Needs Postgres 18: it runs where `DATABASE_URL` is
 * set (CI), e.g. `DATABASE_URL=postgresql://… pnpm nx test banner-api`.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import {
  EngagementAudience,
  EngagementGoal,
  EngagementPlacement,
  PrismaClient,
} from '@prisma/client';
import {
  EngagementRuleService,
  EngagementRuleWithStages,
  ReaderContext,
  matchingRules,
  resolvePrompts,
} from '@wepublish/engagement/api';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { BannerActionRole } from './banner-action.model';
import { BannerDocumentType, LoginStatus } from './banner.model';
import { primaryBannerOf, toBanner } from './to-banner';

const DATABASE_URL = process.env['DATABASE_URL'];
const ROOT = resolve(__dirname, '../../../../..');
const PRISMA = join(ROOT, 'libs/api/prisma');
const MIGRATION = '20261125090000_audience_engagement';

/** Master's `LoginStatus`, as stored. */
const STORED: Record<LoginStatus, string> = {
  [LoginStatus.ALL]: 'all',
  [LoginStatus.LOGGED_IN]: 'logged_in',
  [LoginStatus.LOGGED_OUT]: 'logged_out',
  [LoginStatus.SUBSCRIBED]: 'subscribed',
  [LoginStatus.UNSUBSCRIBED]: 'unsubscribed',
  [LoginStatus.PAYWALL_BYPASSED]: 'paywall_bypassed',
};

const STATUSES = Object.values(LoginStatus);

type MasterAction = {
  id: string;
  label: string;
  url: string;
  style: string;
  role: BannerActionRole;
};

type MasterBanner = {
  id: string;
  title: string;
  text: string;
  cta: string | null;
  html: string | null;
  embedUrl: string | null;
  imageId: string | null;
  active: boolean;
  collapsible: boolean;
  hideForMinutes: number;
  delay: number;
  showOnArticles: boolean;
  showOnPages: string[];
  showForLoginStatus: LoginStatus;
  actions: MasterAction[];
};

type MasterArgs = {
  documentType: BannerDocumentType;
  documentId: string;
  loggedIn: boolean;
  hasSubscription: boolean;
  hasPaywallBypass: boolean;
};

// Sortable uuids, so creation order is id order as with master's uuidv7.
const uuid = (n: number) =>
  `00000000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;

const PAGE_1 = uuid(9001);
const PAGE_2 = uuid(9002);
const IMAGE = 'image-1';

/** Master's `loadPrimaryBanner`: the banners it could have answered. */
function masterChoices(banners: MasterBanner[], args: MasterArgs) {
  let statuses: LoginStatus[] = [];

  if (!args.hasSubscription && !args.loggedIn) {
    statuses = [LoginStatus.LOGGED_OUT, LoginStatus.UNSUBSCRIBED];
  }

  if (!args.hasSubscription && args.loggedIn) {
    statuses = [LoginStatus.UNSUBSCRIBED, LoginStatus.LOGGED_IN];
  }

  if (args.hasSubscription && args.loggedIn) {
    statuses = [LoginStatus.SUBSCRIBED, LoginStatus.LOGGED_IN];
  }

  if (args.hasPaywallBypass) {
    statuses = [LoginStatus.PAYWALL_BYPASSED, ...statuses];
  }

  statuses = [...statuses, LoginStatus.ALL];

  const candidates = banners.filter(
    banner =>
      banner.active &&
      statuses.includes(banner.showForLoginStatus) &&
      (args.documentType === BannerDocumentType.ARTICLE ?
        banner.showOnArticles
      : banner.showOnPages.includes(args.documentId))
  );
  const rank = (banner: MasterBanner) =>
    statuses.indexOf(banner.showForLoginStatus);
  const best = Math.min(...candidates.map(rank));

  // Master sorted stably over an unordered query: any of the best could win.
  return candidates.filter(banner => rank(banner) === best).map(({ id }) => id);
}

const WHERE: Array<Pick<MasterBanner, 'showOnArticles' | 'showOnPages'>> = [
  { showOnArticles: true, showOnPages: [] },
  { showOnArticles: false, showOnPages: [PAGE_1] },
  { showOnArticles: true, showOnPages: [PAGE_1, PAGE_2] },
  { showOnArticles: false, showOnPages: [] },
];

/** Every login status at every kind of place, plus inactive ones; every field varies. */
const BANNERS: MasterBanner[] = [
  ...STATUSES.flatMap(status => WHERE.map(where => ({ status, where }))),
  ...STATUSES.map(status => ({ status, where: WHERE[2], inactive: true })),
].map(({ status, where, ...rest }, index) => {
  const id = uuid(index + 1);
  const inactive = 'inactive' in rest;

  return {
    id,
    title: index % 7 === 3 ? '' : `Banner ${index}`,
    text: `Text ${index}`,
    cta: index % 3 === 0 ? null : `Call ${index}`,
    html: index % 5 === 1 ? `<p>Html ${index}</p>` : null,
    embedUrl: index % 6 === 2 ? `https://embed.example.com/${index}` : null,
    imageId: index % 4 === 0 ? IMAGE : null,
    active: !inactive,
    collapsible: index % 2 === 0,
    hideForMinutes: [0, 1, 60, 1440, 100000][index % 5],
    delay: [0, 3, 30][index % 3],
    showForLoginStatus: status,
    ...where,
    actions: [
      BannerActionRole.PRIMARY,
      BannerActionRole.CANCEL,
      BannerActionRole.OTHER,
    ]
      .slice(0, index % 4)
      .map((role, position) => ({
        id: uuid(10000 + index * 10 + position),
        label: `Action ${index}.${position}`,
        url: position === 1 ? '' : `https://example.com/${index}/${position}`,
        style: position === 0 ? 'primary' : '',
        role,
      })),
  };
});

const READERS = [
  { loggedIn: false, hasSubscription: false },
  { loggedIn: true, hasSubscription: false },
  { loggedIn: true, hasSubscription: true },
].flatMap(reader =>
  [false, true].map(hasPaywallBypass => ({ ...reader, hasPaywallBypass }))
);

const DOCUMENTS = [
  { documentType: BannerDocumentType.ARTICLE, documentId: 'article-1' },
  { documentType: BannerDocumentType.PAGE, documentId: PAGE_1 },
  { documentType: BannerDocumentType.PAGE, documentId: PAGE_2 },
  { documentType: BannerDocumentType.PAGE, documentId: uuid(9999) },
];

const SITUATIONS = READERS.flatMap(reader =>
  DOCUMENTS.map(document => ({ ...reader, ...document }))
);

const describeFor = (args: MasterArgs) =>
  `${args.loggedIn ? 'logged in' : 'logged out'}${
    args.hasSubscription ? ', subscribed' : ''
  }${args.hasPaywallBypass ? ', bypass' : ''} on ${
    args.documentType === BannerDocumentType.ARTICLE ?
      'an article'
    : `page ${args.documentId}`
  }`;

const sql = (value: string | null) =>
  value === null ? 'NULL' : `'${value.replace(/'/g, "''")}'`;

const client = (url: string) =>
  new PrismaClient({
    adapter: new PrismaPg({
      connectionString: url,
      options: '-c timezone=UTC',
    }),
  });

const deploy = (schemaDir: string, url: string) =>
  execFileSync(
    'pnpm',
    [
      '-s',
      'prisma',
      'migrate',
      'deploy',
      '--schema',
      join(schemaDir, 'schema.prisma'),
    ],
    {
      cwd: ROOT,
      env: { ...process.env, DATABASE_URL: url, DIRECT_DATABASE_URL: url },
      stdio: 'pipe',
    }
  );

async function insertMasterData(db: PrismaClient) {
  const statements = [
    `INSERT INTO "pages" ("id", "modifiedAt") VALUES ('${PAGE_1}', now()), ('${PAGE_2}', now())`,
    `INSERT INTO "images" ("id", "modifiedAt", "extension", "fileSize", "format", "mimeType", "height", "width", "tags")
     VALUES ('${IMAGE}', now(), '.png', 1, 'png', 'image/png', 1, 1, '{}')`,
    ...BANNERS.map(
      (banner, index) =>
        `INSERT INTO "banners" ("id", "createdAt", "modifiedAt", "title", "text", "cta", "html", "embedUrl", "imageId",
           "active", "collapsible", "hideForMinutes", "delay", "showOnArticles", "showForLoginStatus")
         VALUES ('${banner.id}', TIMESTAMPTZ '2024-01-01' + interval '${index} minutes', now(),
           ${sql(banner.title)}, ${sql(banner.text)}, ${sql(banner.cta)}, ${sql(banner.html)},
           ${sql(banner.embedUrl)}, ${sql(banner.imageId)}, ${banner.active}, ${banner.collapsible},
           ${banner.hideForMinutes}, ${banner.delay}, ${banner.showOnArticles},
           '${STORED[banner.showForLoginStatus]}')`
    ),
    ...BANNERS.flatMap(banner =>
      banner.actions.map(
        action =>
          `INSERT INTO "banner_actions" ("id", "modifiedAt", "bannerId", "label", "url", "style", "role")
           VALUES ('${action.id}', now(), '${banner.id}', ${sql(action.label)}, ${sql(action.url)},
             ${sql(action.style)}, '${action.role.toLowerCase()}')`
      )
    ),
    ...BANNERS.flatMap(banner =>
      banner.showOnPages.map(
        page =>
          `INSERT INTO "_BannerToPage" ("A", "B") VALUES ('${banner.id}', '${page}')`
      )
    ),
  ];

  for (const statement of statements) {
    await db.$executeRawUnsafe(statement);
  }
}

describe.skipIf(!DATABASE_URL)('banners migrated from master', () => {
  const name = `banner_regression_${process.pid}_${Date.now()}`;
  const url = (DATABASE_URL ?? '').replace(/\/[^/?]+(\?|$)/, `/${name}$1`);
  const schemaDir = mkdtempSync(join(tmpdir(), 'banner-regression-'));
  let admin: PrismaClient;
  let db: PrismaClient;
  let rules: EngagementRuleWithStages[];
  let active: EngagementRuleWithStages[];

  beforeAll(async () => {
    admin = client(DATABASE_URL ?? '');
    await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);

    cpSync(join(PRISMA, 'schema.prisma'), join(schemaDir, 'schema.prisma'));
    cpSync(
      join(PRISMA, 'migrations/migration_lock.toml'),
      join(schemaDir, 'migrations/migration_lock.toml')
    );

    for (const migration of readdirSync(join(PRISMA, 'migrations'))
      .filter(entry => /^\d+_/.test(entry) && entry < MIGRATION)
      .sort()) {
      cpSync(
        join(PRISMA, 'migrations', migration),
        join(schemaDir, 'migrations', migration),
        { recursive: true }
      );
    }

    // Master's schema, then master's data, then the migration.
    deploy(schemaDir, url);
    db = client(url);
    await insertMasterData(db);
    cpSync(
      join(PRISMA, 'migrations', MIGRATION),
      join(schemaDir, 'migrations', MIGRATION),
      { recursive: true }
    );
    deploy(schemaDir, url);

    const service = new EngagementRuleService(
      db,
      {
        getOrLoadNs: (_ns: string, _key: string, load: () => unknown) => load(),
      } as never,
      {} as never
    );

    rules = await service.getRules();
    active = await service.getActiveRules();
  }, 300_000);

  afterAll(async () => {
    await db?.$disconnect();
    await admin?.$executeRawUnsafe(
      `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`
    );
    await admin?.$disconnect();
    rmSync(schemaDir, { recursive: true, force: true });
  });

  it('keeps every banner, as one announcement from the first article on', () => {
    expect(rules.map(({ id }) => id).sort()).toEqual(
      BANNERS.map(({ id }) => id).sort()
    );

    for (const rule of rules) {
      expect(rule).toMatchObject({
        goal: EngagementGoal.ANNOUNCEMENT,
        meterWindowDays: null,
        priority: 0,
        includePeeredArticles: true,
      });
      expect(rule.stages).toHaveLength(1);
      expect(rule.stages[0]).toMatchObject({
        afterArticles: 0,
        placement: EngagementPlacement.BANNER,
        dismissible: true,
      });
    }
  });

  it('names a rule after its banner, or "Banner" when it had no title', () => {
    for (const banner of BANNERS) {
      expect(rules.find(({ id }) => id === banner.id)?.name).toBe(
        banner.title || 'Banner'
      );
    }
  });

  it('gives older websites every field of every banner back', () => {
    for (const banner of BANNERS) {
      const rule = rules.find(({ id }) => id === banner.id);

      if (!rule) {
        throw new Error(`banner ${banner.id} was lost`);
      }

      const { showOnPages, actions, ...migrated } = toBanner(
        rule,
        rule.stages[0]
      );
      const { showOnPages: pages, actions: masterActions, ...fields } = banner;

      expect(migrated).toEqual(fields);
      expect(showOnPages?.map(({ id }) => id).sort()).toEqual(
        [...pages].sort()
      );
      expect(actions).toEqual(masterActions);
    }
  });

  it('keeps who sees a banner, for every reader master knew', () => {
    const audience = new Map(
      rules.map(rule => [
        rule.id,
        {
          audiences: rule.audiences,
          excludedAudiences: rule.excludedAudiences,
        },
      ])
    );
    const expected: Record<
      LoginStatus,
      {
        audiences: EngagementAudience[];
        excludedAudiences: EngagementAudience[];
      }
    > = {
      [LoginStatus.ALL]: { audiences: [], excludedAudiences: [] },
      [LoginStatus.LOGGED_OUT]: {
        audiences: [EngagementAudience.ANONYMOUS],
        excludedAudiences: [],
      },
      [LoginStatus.LOGGED_IN]: {
        audiences: [],
        excludedAudiences: [EngagementAudience.ANONYMOUS],
      },
      [LoginStatus.SUBSCRIBED]: {
        audiences: [EngagementAudience.MEMBERS],
        excludedAudiences: [],
      },
      [LoginStatus.UNSUBSCRIBED]: {
        audiences: [],
        excludedAudiences: [EngagementAudience.MEMBERS],
      },
      [LoginStatus.PAYWALL_BYPASSED]: {
        audiences: [EngagementAudience.PAYWALL_BYPASSED],
        excludedAudiences: [],
      },
    };

    for (const banner of BANNERS) {
      expect(audience.get(banner.id)).toEqual(
        expected[banner.showForLoginStatus]
      );
    }
  });

  // Every banner alone, every pair, and all of them at once.
  const sets = () => {
    const ids = BANNERS.map(({ id }) => id);

    return [
      ...ids.map(id => [id]),
      ...ids.flatMap((a, i) => ids.slice(i + 1).map(b => [a, b])),
      ids,
    ];
  };

  it('answers older websites with the banner master answered, for every reader and place', () => {
    const wrong: string[] = [];

    for (const ids of sets()) {
      const banners = BANNERS.filter(({ id }) => ids.includes(id));
      const subset = active.filter(({ id }) => ids.includes(id));

      for (const args of SITUATIONS) {
        const choices = masterChoices(banners, args);
        const answer = primaryBannerOf(subset, args)?.id;

        if (choices.length ? !choices.includes(answer ?? '') : answer) {
          wrong.push(
            `${describeFor(args)} with ${ids
              .map(id => {
                const banner = BANNERS.find(b => b.id === id);

                return `${banner?.showForLoginStatus}${banner?.active ? '' : ' (inactive)'}`;
              })
              .join(
                ' + '
              )}: master ${choices.length ? choices.join('|') : 'none'}, now ${answer ?? 'none'}`
          );
        }
      }
    }

    expect(wrong.slice(0, 20)).toEqual([]);
  });

  it("shows readers of today's websites the banner master showed them", () => {
    const wrong: string[] = [];
    const readerOf = (args: MasterArgs): ReaderContext => ({
      kind: args.loggedIn ? 'user' : 'anonymous',
      privileged: false,
      loggedIn: args.loggedIn,
      userId: args.loggedIn ? 'user-1' : undefined,
      activeMemberPlanIds: args.hasSubscription ? ['plan-1'] : [],
      newsletter: 'unknown',
      paywallBypassed: args.hasPaywallBypass,
    });

    for (const ids of sets()) {
      const banners = BANNERS.filter(({ id }) => ids.includes(id));
      const subset = active.filter(({ id }) => ids.includes(id));

      for (const args of SITUATIONS) {
        const choices = masterChoices(banners, args);
        // The website fills its banner slot with the first banner prompt.
        const [first] = resolvePrompts({
          rules: matchingRules(
            subset,
            readerOf(args),
            args.documentType === BannerDocumentType.PAGE ?
              { kind: 'page', pageId: args.documentId }
            : {
                kind: 'article',
                articleId: args.documentId,
                contentGateDisabled: false,
                peered: false,
              }
          ),
          now: new Date(),
        }).filter(
          ({ stage }) => stage.placement === EngagementPlacement.BANNER
        );
        const answer = first?.rule.id;

        if (choices.length ? !choices.includes(answer ?? '') : answer) {
          wrong.push(
            `${describeFor(args)}: master ${choices.join('|') || 'none'}, now ${answer ?? 'none'}`
          );
        }
      }
    }

    expect(wrong.slice(0, 20)).toEqual([]);
  });
});
