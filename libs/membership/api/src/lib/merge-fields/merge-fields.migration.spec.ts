import { createTestDatabase, TestDatabase } from '@wepublish/testing/prisma';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const migration = readFileSync(
  join(
    __dirname,
    '../../../../../api/prisma/migrations/20261214110000_add_newsletter_merge_fields/migration.sql'
  ),
  'utf8'
);

describe('the migration that fills newsletter_merge_fields', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase();
  }, 300_000);

  afterAll(() => db?.drop());

  beforeEach(async () => {
    await db.query(`
      DROP TABLE IF EXISTS "newsletter_merge_fields";
      DELETE FROM "settings.syncprovider";
    `);
  });

  const givenSyncProvider = (
    id: string,
    mappings: { tag: string; expression: string }[]
  ) =>
    db.query(
      `INSERT INTO "settings.syncprovider"
         (id, "modifiedAt", type, name, "mailchimp_mergeFieldMappings")
       VALUES ($1, now(), 'mailchimp', $2, $3::jsonb)`,
      [id, `Sync ${id}`, JSON.stringify(mappings)]
    );

  const definitions = () =>
    db.query(
      `SELECT tag, label, description, expression, fallback, position
         FROM "newsletter_merge_fields" ORDER BY position`
    );

  it('copies the mappings of the one sync configuration, in their order', async () => {
    await givenSyncProvider('sync-1', [
      { tag: 'FNAME', expression: 'user.firstName' },
      { tag: 'ACTIVE_ABO', expression: 'active_abo' },
      { tag: 'NAME', expression: 'user.firstName|user.name' },
    ]);

    await db.query(migration);

    expect(await definitions()).toEqual([
      {
        tag: 'FNAME',
        label: 'FNAME',
        description: null,
        expression: 'user.firstName',
        fallback: '',
        position: 0,
      },
      {
        tag: 'ACTIVE_ABO',
        label: 'ACTIVE_ABO',
        description: null,
        expression: 'active_abo',
        fallback: '',
        position: 1,
      },
      {
        tag: 'NAME',
        label: 'NAME',
        description: null,
        expression: 'user.firstName|user.name',
        fallback: '',
        position: 2,
      },
    ]);
  });

  it('creates an empty table without a sync configuration', async () => {
    await db.query(migration);

    expect(await definitions()).toEqual([]);
  });

  it('refuses to run with two sync configurations, naming them', async () => {
    await givenSyncProvider('sync-1', []);
    await givenSyncProvider('sync-2', [
      { tag: 'FNAME', expression: 'user.firstName' },
    ]);

    await expect(db.query(migration)).rejects.toThrow(
      /2 rows in settings\.syncprovider: sync-1 \(Sync sync-1\), sync-2 \(Sync sync-2\)/
    );
  });

  it('refuses to run when two mappings share a tag, naming it', async () => {
    await givenSyncProvider('sync-1', [
      { tag: 'FNAME', expression: 'user.firstName' },
      { tag: 'FNAME', expression: 'user.name' },
      { tag: 'LNAME', expression: 'user.name' },
    ]);

    await expect(db.query(migration)).rejects.toThrow(
      /mappings share a tag: FNAME/
    );
  });
});
