import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSchema } from 'graphql';
import { filterSchema } from './schema-filter';
import { checkOperation, OperationRefused } from './operation-guard';

const fullSchema = buildSchema(
  readFileSync(
    join(__dirname, '../../../../../../apps/api-example/schema-v2.graphql'),
    'utf8'
  )
);

const limits = { maxDepth: 10, maxComplexity: 1000 };

const filtered = {
  read: filterSchema(fullSchema, { writeEnabled: false }),
  write: filterSchema(fullSchema, { writeEnabled: true }),
};

const check = (
  source: string,
  {
    kind = 'query' as const,
    writeEnabled = false,
    variables = {},
    ...rest
  }: Partial<{
    kind: 'query' | 'mutation';
    writeEnabled: boolean;
    variables: Record<string, unknown>;
    maxDepth: number;
    maxComplexity: number;
  }> = {}
) =>
  checkOperation({
    source,
    kind,
    variables,
    fullSchema,
    filteredSchema: writeEnabled ? filtered.write : filtered.read,
    ...limits,
    ...rest,
  });

const refusal = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(OperationRefused);
    return (error as Error).message;
  }

  throw new Error('was not refused');
};

describe('checkOperation', () => {
  it('passes a single query and names it', () => {
    expect(
      check('query Latest { articles(take: 5) { nodes { id } } }')
    ).toMatchObject({ operationName: 'Latest' });
  });

  it('passes fragments', () => {
    expect(() =>
      check(
        'query { articles(take: 2) { nodes { ...A } } } fragment A on Article { id }'
      )
    ).not.toThrow();
  });

  it.each([
    [
      'two queries, even when one is named',
      'query A { tags { nodes { id } } } query B { tags { nodes { id } } }',
    ],
    [
      'a mutation hidden next to a query',
      'query A { tags { nodes { id } } } mutation B { deleteTag(id: "1") { id } }',
    ],
  ])('refuses %s', (_, source) => {
    expect(refusal(() => check(source, { writeEnabled: true }))).toMatch(
      /exactly one operation/i
    );
  });

  it('refuses a mutation through the query tool', () => {
    expect(
      refusal(() =>
        check('mutation { deleteTag(id: "1") { id } }', { writeEnabled: true })
      )
    ).toMatch(/query/);
  });

  it('refuses a query through the mutation tool', () => {
    expect(
      refusal(() =>
        check('{ tags { nodes { id } } }', {
          kind: 'mutation',
          writeEnabled: true,
        })
      )
    ).toMatch(/mutation/);
  });

  it('refuses a mutation while writing is off', () => {
    expect(
      refusal(() =>
        check('mutation { deleteTag(id: "1") { id } }', { kind: 'mutation' })
      )
    ).toMatch(/writing is switched off/i);
  });

  it('refuses subscriptions', () => {
    expect(refusal(() => check('subscription { foo }'))).toMatch(/query/);
  });

  it.each([
    '{ __schema { types { name } } }',
    '{ __type(name: "Peer") { fields { name } } }',
    '{ articles { nodes { latest { __type(name: "x") { name } } } } }',
  ])('refuses introspection: %s', source => {
    expect(refusal(() => check(source))).toMatch(/get_schema/);
  });

  it('allows __typename', () => {
    expect(() => check('{ tags { nodes { __typename id } } }')).not.toThrow();
  });

  it('refuses denied fields, also inside fragments', () => {
    expect(
      refusal(() => check('{ peers { ...P } } fragment P on Peer { id token }'))
    ).toContain('Cannot query field "token"');
  });

  it('refuses documents the real schema rejects', () => {
    expect(
      refusal(() => check('{ tags(take: "many") { nodes { id } } }'))
    ).toBeTruthy();
  });

  it('reports syntax errors', () => {
    expect(refusal(() => check('{ tags { '))).toMatch(/Syntax Error/);
  });

  it('refuses documents nested deeper than allowed', () => {
    expect(
      refusal(() =>
        check('{ articles { nodes { latest { image { id } } } } }', {
          maxDepth: 3,
        })
      )
    ).toMatch(/depth 5.*3/);
  });

  it('counts pages: take multiplies the list below it', () => {
    const source = '{ articles(take: 100) { nodes { id url } } }';

    expect(() => check(source, { maxComplexity: 250 })).not.toThrow();
    expect(refusal(() => check(source, { maxComplexity: 150 }))).toMatch(
      /complexity/
    );
  });

  it('counts a fragment every time it is spread', () => {
    const fragment = 'fragment T on Query { tags(take: 100) { nodes { id } } }';

    expect(() =>
      check(`{ ...T } ${fragment}`, { maxComplexity: 150 })
    ).not.toThrow();
    expect(
      refusal(() => check(`{ ...T ...T } ${fragment}`, { maxComplexity: 150 }))
    ).toMatch(/complexity is 204/);
  });

  it('counts a fragment with the page size of the place it is spread in', () => {
    expect(
      refusal(() =>
        check(
          `{
            small: articles(take: 1) { ...N }
            large: articles(take: 100) { ...N }
            again: articles(take: 1) { ...N }
          }
          fragment N on PaginatedArticles { nodes { id } }`,
          { maxComplexity: 1 }
        )
      )
    ).toMatch(/complexity is 108,/);
  });

  // 2^20 spreads in 21 fragments: walking each spread would freeze the API
  it('walks a fragment once, however often it is spread', () => {
    const levels = 20;
    const fragments = Array.from(
      { length: levels },
      (_, level) =>
        `fragment F${level} on Query { ...F${level + 1} ...F${level + 1} }`
    ).join(' ');
    const lookups = vi.spyOn(fullSchema, 'getType');

    try {
      expect(
        refusal(() =>
          check(
            `{ ...F0 } ${fragments} fragment F${levels} on Query { tags { nodes { id } } }`
          )
        )
      ).toMatch(/complexity/);
      expect(lookups.mock.calls.length).toBeLessThan(10_000);
    } finally {
      lookups.mockRestore();
    }
  });

  it('reads take from the variables', () => {
    const source =
      'query ($take: Int) { articles(take: $take) { nodes { id url } } }';

    expect(() =>
      check(source, { maxComplexity: 250, variables: { take: 100 } })
    ).not.toThrow();
    expect(
      refusal(() =>
        check(source, { maxComplexity: 150, variables: { take: 100 } })
      )
    ).toMatch(/complexity/);
  });

  it.each([
    [
      'the default of a variable',
      'query ($take: Int = 50000) { articles(take: $take) { nodes { id } } }',
    ],
    ['the default of the argument itself', '{ sitemapArticles { url } }'],
    ['a negative take', '{ articles(take: -50000) { nodes { id } } }'],
  ])('counts a page size that comes from %s', (_, source) => {
    expect(refusal(() => check(source))).toMatch(/complexity/);
  });

  it('prefers the variable over its default', () => {
    expect(() =>
      check(
        'query ($take: Int = 50000) { articles(take: $take) { nodes { id } } }',
        { variables: { take: 5 } }
      )
    ).not.toThrow();
    expect(() => check('{ sitemapArticles(take: 5) { url } }')).not.toThrow();
  });

  it.each([
    [
      'of the wrong type',
      'query ($take: Int) { articles(take: $take) { nodes { id } } }',
      { take: 'many' },
    ],
    [
      'that are missing',
      'query ($id: String!) { article(id: $id) { id } }',
      {},
    ],
    [
      'that are null where a value is needed',
      'query ($take: Int = 5) { tags(take: $take) { nodes { id } } }',
      { take: null },
    ],
  ])('refuses variables %s', (_, source, variables) => {
    expect(refusal(() => check(source, { variables }))).toMatch(
      /"(take|\$take|\$id)"/
    );
  });
});
