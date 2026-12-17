import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildSchema,
  GraphQLObjectType,
  GraphQLSchema,
  isEnumType,
  isInputObjectType,
  isInterfaceType,
  isObjectType,
} from 'graphql';
import type { TestContext } from 'vitest';
import { reachableTypes } from '../testing/reachable-types';
import { filterSchema } from './schema-filter';

const HOW_TO_DESCRIBE = `
The AI sees these over MCP without a description, and small models act on the
descriptions alone. Describe it: what it does, units, what happens when it is
left out. -u only drops lines that disappeared, it never accepts a new one.
`;

const HOW_TO_RENAME = `
A description or deprecation reason the AI reads over MCP names a Query or
Mutation field that MCP removes at every level, so the AI tries a call it can
never make. Name the field it can use instead, or none. Where the word only
means the plain thing (revenue, not the query revenue), add the line to
naming-removed.txt by hand. -u only drops lines that disappeared, it never
accepts a new one.
`;

const UPDATE = 'pnpm nx test mcp-api schema-descriptions --skip-nx-cache -u';

const fullSchema = buildSchema(
  readFileSync(
    join(__dirname, '../../../../../../apps/api-example/schema-v2.graphql'),
    'utf8'
  )
);

const schema = filterSchema(fullSchema, {
  writeEnabled: true,
  dangerous: true,
  personalData: true,
});

const types = reachableTypes(schema);

const rootsOf = (of: GraphQLSchema) =>
  [of.getQueryType(), of.getMutationType()].filter(
    (root): root is GraphQLObjectType => !!root
  );

const isUndescribed = ({ description }: { description?: string | null }) =>
  !description?.trim();

const undescribed = [
  ...rootsOf(schema).flatMap(root =>
    Object.values(root.getFields()).flatMap(field => [
      ...(isUndescribed(field) ? [`${root.name}.${field.name}`] : []),
      ...field.args
        .filter(isUndescribed)
        .map(arg => `${root.name}.${field.name}(${arg.name}:)`),
    ])
  ),
  ...types.flatMap(type =>
    isInputObjectType(type) ?
      Object.values(type.getFields())
        .filter(isUndescribed)
        .map(field => `${type.name}.${field.name}`)
    : isEnumType(type) ?
      type
        .getValues()
        .filter(isUndescribed)
        .map(value => `${type.name}.${value.name}`)
    : []
  ),
].sort();

const shownRootFields = new Set(
  rootsOf(schema).flatMap(root => Object.keys(root.getFields()))
);

const removedRootFields = new Set(
  rootsOf(fullSchema)
    .flatMap(root => Object.keys(root.getFields()))
    .filter(name => !shownRootFields.has(name))
);

const descriptions = types.flatMap(type => [
  {
    coordinate: type.name,
    description: type.description,
    deprecationReason: null,
  },
  ...(isObjectType(type) || isInterfaceType(type) ?
    Object.values(type.getFields()).flatMap(field => [
      { coordinate: `${type.name}.${field.name}`, ...field },
      ...field.args.map(arg => ({
        coordinate: `${type.name}.${field.name}(${arg.name}:)`,
        ...arg,
      })),
    ])
  : isInputObjectType(type) ?
    Object.values(type.getFields()).map(field => ({
      coordinate: `${type.name}.${field.name}`,
      ...field,
    }))
  : isEnumType(type) ?
    type.getValues().map(value => ({
      coordinate: `${type.name}.${value.name}`,
      ...value,
    }))
  : []),
]);

const namingRemoved = descriptions
  .flatMap(({ coordinate, description, deprecationReason }) =>
    [...new Set([description, deprecationReason].join(' ').match(/\w+/g))]
      .filter(word => removedRootFields.has(word))
      .map(name => `${coordinate} names ${name}`)
  )
  .sort();

const expectNoNewLines = async (
  { annotate }: TestContext,
  file: string,
  found: string[],
  howTo: string
) => {
  const path = join(__dirname, file);
  const exists = existsSync(path);
  const known =
    exists ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : found;
  const now = new Set(found);
  const before = new Set(known);
  const gone = known.filter(line => !now.has(line));

  if (gone.length) {
    await annotate(
      `Lines of ${file} that no longer apply: ${gone.length}. Drop them with ${UPDATE}`,
      'notice'
    );
  }

  if (
    !exists ||
    expect.getState().snapshotState.snapshotUpdateState === 'all'
  ) {
    await expect(
      `${known.filter(line => now.has(line)).join('\n')}\n`
    ).toMatchFileSnapshot(`./${file}`);
  }

  expect(
    found.filter(line => !before.has(line)),
    howTo
  ).toEqual([]);
};

it('describes everything new the AI can call or send over MCP', context =>
  expectNoNewLines(context, 'undescribed.txt', undescribed, HOW_TO_DESCRIBE));

it('names no field in a description that MCP never shows', context =>
  expectNoNewLines(
    context,
    'naming-removed.txt',
    namingRemoved,
    HOW_TO_RENAME
  ));
