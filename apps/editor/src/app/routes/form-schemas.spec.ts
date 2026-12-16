import { formLeafPaths } from '@wepublish/form/core';
import { existsSync, readdirSync } from 'fs';
import { join, relative } from 'path';
import { z } from 'zod/v4';

const root = join(__dirname, '../../../../..');

const schemaFiles = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter(file => file.endsWith('.schema.ts'))
    .map(file => relative(root, join(dir, file)));

const files = [
  join(root, 'apps/editor/src/app/routes'),
  ...readdirSync(join(root, 'libs'))
    .map(lib => join(root, 'libs', lib, 'editor/src'))
    .filter(dir => existsSync(dir)),
].flatMap(schemaFiles);

describe('form schemas', () => {
  const loaded = new Map<string, Record<string, unknown>>();

  beforeAll(async () => {
    for (const file of files) {
      loaded.set(file, await import(join(root, file)));
    }
  }, 180_000);

  it('finds the schemas of the routes and of the editor libs', () => {
    expect(
      files.filter(file => file.startsWith('apps/')).length
    ).toBeGreaterThan(25);
    expect(
      files.filter(file => file.startsWith('libs/')).length
    ).toBeGreaterThan(4);
  });

  it.each(files)(
    '%s says of every field that looks secret whether it is',
    file => {
      const schemas = Object.values(loaded.get(file) ?? {}).filter(
        (value): value is z.ZodType => value instanceof z.ZodType
      );

      expect(schemas.length).toBeGreaterThan(0);
      schemas.forEach(schema =>
        expect(() => formLeafPaths(schema)).not.toThrow()
      );
    }
  );
});
