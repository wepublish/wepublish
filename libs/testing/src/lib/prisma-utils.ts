import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Client } from 'pg';

export const createPrismaClient = () => {
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL || 'postgresql://',
    options: '-c timezone=UTC',
    max: parseInt(process.env['DATABASE_POOL_SIZE'] ?? '20'),
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 10_000,
  });
  return new PrismaClient({ adapter });
};

export const clearDatabase = async (
  prismaService: PrismaClient,
  tables_left: string[]
) => {
  while (tables_left.length > 0) {
    const tables = tables_left;
    for (const table of tables) {
      try {
        await prismaService.$executeRawUnsafe(
          `TRUNCATE TABLE "${table}" CASCADE;`
        );
        const index = tables_left.indexOf(table);
        if (index !== -1) {
          tables_left.splice(index, 1);
        }
      } catch (e) {
        //
      }
    }
  }
};

interface Table {
  table_name: string;
}
export const clearFullDatabase = async (prismaService: PrismaClient) => {
  const tables = await prismaService.$queryRaw<Table[]>(
    Prisma.sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
  );
  const t: string[] = [];
  for (const table of tables) {
    t.push(table.table_name);
  }
  await clearDatabase(prismaService, t);
};

const findWorkspaceRoot = () => {
  let dir = process.cwd();

  while (!existsSync(join(dir, 'nx.json'))) {
    const parent = dirname(dir);

    if (parent === dir) {
      throw new Error('createTestDatabase: no nx.json above ' + process.cwd());
    }

    dir = parent;
  }

  return dir;
};

const withDatabase = (connectionString: string, database: string) => {
  const url = new URL(connectionString);
  url.pathname = `/${database}`;
  url.search = '';

  return url.toString();
};

const migrationsHash = (root: string) => {
  const dir = join(root, 'libs/api/prisma/migrations');
  const hash = createHash('sha1');

  for (const name of readdirSync(dir).sort()) {
    const file = join(dir, name, 'migration.sql');

    if (existsSync(file)) {
      hash.update(name).update(readFileSync(file));
    }
  }

  return hash.digest('hex').slice(0, 12);
};

export type TestDatabase = {
  url: string;
  prisma: PrismaClient;
  /** Runs SQL through a plain connection, several statements at once. */
  query: (sql: string, values?: unknown[]) => Promise<unknown[]>;
  drop: () => Promise<void>;
};

/**
 * A database of its own for one spec file, with every migration applied.
 *
 * The migrations run once per set of migration files into a template
 * database (`wp_spec_tpl_<hash>`), and each call clones that template, which
 * takes well under a second. Only the server of DATABASE_URL is used; the
 * database it names is never touched.
 */
export const createTestDatabase = async (): Promise<TestDatabase> => {
  const serverUrl = process.env['DATABASE_URL'];

  if (!serverUrl) {
    throw new Error('createTestDatabase needs DATABASE_URL');
  }

  const root = findWorkspaceRoot();
  const template = `wp_spec_tpl_${migrationsHash(root)}`;
  const name = `wp_spec_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  const admin = new Client({
    connectionString: withDatabase(serverUrl, 'postgres'),
  });
  await admin.connect();

  try {
    await admin.query(`SELECT pg_advisory_lock(hashtext('wp_spec_tpl'))`);

    try {
      const { rowCount } = await admin.query(
        'SELECT 1 FROM pg_database WHERE datname = $1',
        [template]
      );

      if (!rowCount) {
        const stale = await admin.query<{ datname: string }>(
          `SELECT datname FROM pg_database WHERE datname LIKE 'wp_spec_tpl_%'`
        );

        for (const { datname } of stale.rows) {
          await admin.query(
            `DROP DATABASE IF EXISTS "${datname}" WITH (FORCE)`
          );
        }

        const building = `${template}_building`;
        const buildingUrl = withDatabase(serverUrl, building);
        await admin.query(`DROP DATABASE IF EXISTS "${building}" WITH (FORCE)`);
        await admin.query(`CREATE DATABASE "${building}"`);

        execFileSync('pnpm', ['prisma', 'migrate', 'deploy'], {
          cwd: root,
          env: {
            ...process.env,
            DATABASE_URL: buildingUrl,
            DIRECT_DATABASE_URL: buildingUrl,
          },
          stdio: 'pipe',
        });

        await admin.query(
          `ALTER DATABASE "${building}" RENAME TO "${template}"`
        );
      }
    } finally {
      await admin.query(`SELECT pg_advisory_unlock(hashtext('wp_spec_tpl'))`);
    }

    await admin.query(`CREATE DATABASE "${name}" TEMPLATE "${template}"`);
  } finally {
    await admin.end();
  }

  const url = withDatabase(serverUrl, name);
  const adapter = new PrismaPg({
    connectionString: url,
    options: '-c timezone=UTC',
    max: 10,
  });
  const prisma = new PrismaClient({ adapter });

  const query = async (sql: string, values?: unknown[]) => {
    const client = new Client({ connectionString: url });
    await client.connect();

    try {
      const result = await client.query(sql, values);

      return Array.isArray(result) ?
          result.flatMap(r => r.rows ?? [])
        : result.rows;
    } finally {
      await client.end();
    }
  };

  const drop = async () => {
    await prisma.$disconnect();
    const client = new Client({
      connectionString: withDatabase(serverUrl, 'postgres'),
    });
    await client.connect();

    try {
      await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    } finally {
      await client.end();
    }
  };

  return { url, prisma, query, drop };
};
