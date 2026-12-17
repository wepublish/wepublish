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

const limits = { maxDepth: 10, maxComplexity: 5000 };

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
  it.each([
    [
      'fragments that double',
      `{ ...F0 } ${Array.from({ length: 60 }, (_, index) => `fragment F${index} on Query { ...F${index + 1} ...F${index + 1} }`).join(' ')} fragment F60 on Query { __typename }`,
    ],
    [
      'fragments that double below a field',
      `{ articles(take: 1) { nodes { ...F0 } } } ${Array.from({ length: 60 }, (_, index) => `fragment F${index} on Article { ...F${index + 1} ...F${index + 1} }`).join(' ')} fragment F60 on Article { id }`,
    ],
    [
      'the same field again and again',
      `{ articles(take: 1) { nodes { ${'id '.repeat(1900)} } } }`,
    ],
    [
      'many aliases with fields that could conflict',
      `{ ${'articles(take: 1) { nodes { id slug } } '.repeat(130)} }`,
    ],
  ])(
    'is done with %s in a moment',
    (_, source) => {
      const started = performance.now();

      try {
        check(source);
      } catch (error) {
        expect(error).toBeInstanceOf(OperationRefused);
      }

      expect(performance.now() - started).toBeLessThan(5_000);
    },
    60_000
  );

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

  it('says how the cost comes about', () => {
    expect(
      refusal(() =>
        check('{ articles(take: 100) { nodes { id url } } }', {
          maxComplexity: 150,
        })
      )
    ).toMatch(/complexity is 202, the limit is 150.*multiplies.*smaller take/s);
  });

  it('says how much smaller', () => {
    expect(
      refusal(() =>
        check('{ articles(take: 100) { nodes { id url } } }', {
          maxComplexity: 50,
        })
      )
    ).toMatch(/5 times smaller/);
  });

  it('weighs a chain of fragments without walking it twice', () => {
    const levels = 60;
    const chain = Array.from(
      { length: levels },
      (_, i) =>
        `fragment f${i} on Query { ${i === levels - 1 ? 'me { id }' : `...f${i + 1} ...f${i + 1}`} }`
    ).join(' ');
    const started = performance.now();

    expect(refusal(() => check(`{ ...f0 } ${chain}`))).toMatch(
      /complexity|top level/
    );
    expect(performance.now() - started).toBeLessThan(10_000);
  });

  it('counts a fragment by the page size it is used under', () => {
    const fragment = 'fragment F on PaginatedArticles { nodes { id } }';

    expect(
      refusal(() =>
        check(
          `{ a: articles(take: 1) { ...F } b: articles(take: 100) { ...F } } ${fragment}`,
          { maxComplexity: 100 }
        )
      )
    ).toMatch(/complexity is 105/);
  });

  it('refuses the same field over and over under other names', () => {
    const repeat = (count: number) =>
      `{ ${Array.from({ length: count }, (_, i) => `a${i}: me { id }`).join(' ')} }`;

    expect(() => check(repeat(20))).not.toThrow();
    expect(refusal(() => check(repeat(21)))).toMatch(
      /21 fields at the top level.*20/
    );
    expect(
      refusal(() =>
        check(
          `{ ...F ${repeat(15).slice(1, -1)} } fragment F on Query { b1: me { id } b2: me { id } b3: me { id } b4: me { id } b5: me { id } b6: me { id } }`
        )
      )
    ).toMatch(/21 fields at the top level/);
  });

  it.each([
    ['in one place', `{ me { ${'id '.repeat(1900)} } }`],
    [
      'spread over fragments',
      `{ me { ${Array.from({ length: 10 }, (_, i) => `...F${i}`).join(' ')} } } ${Array.from(
        { length: 10 },
        (_, i) => `fragment F${i} on SensitiveDataUser { ${'id '.repeat(180)} }`
      ).join(' ')}`,
    ],
  ])(
    'refuses a field repeated so often that checking it blocks the API: %s',
    (_, source) => {
      const started = performance.now();

      expect(refusal(() => check(source))).toMatch(/"id" .*200 times/);
      expect(performance.now() - started).toBeLessThan(1_000);
    }
  );

  it('refuses a document too long to check, and says what to do instead', () => {
    expect(refusal(() => check(`{ me { ${'id '.repeat(2000)} } }`))).toMatch(
      /2000 tokens.*variables/s
    );
  });

  it.each([
    [
      'a value',
      '{ invoices(sort: DueAt) { totalCount } }',
      {},
      'InvoiceSort has: CreatedAt, ModifiedAt, PaidAt.',
    ],
    [
      'a value in the variables',
      'query ($sort: InvoiceSort) { invoices(sort: $sort) { totalCount } }',
      { sort: 'DueAt' },
      'InvoiceSort has: CreatedAt, ModifiedAt, PaidAt.',
    ],
    [
      'a field of a filter',
      '{ discountCodes(filter: { code: "x" }) { totalCount } }',
      {},
      'DiscountCodeFilter has: from, memberPlans, to.',
    ],
    [
      'a field',
      '{ memberPlans { nodes { availablePaymentMethods { price } } } }',
      {},
      'AvailablePaymentMethod has: forceAutoRenewal, ',
    ],
  ])(
    'names what there is instead of %s that does not exist',
    (_, source, variables, names) => {
      expect(refusal(() => check(source, { variables }))).toContain(names);
    }
  );

  it('names the same type once, and not all of the API', () => {
    const message = refusal(() =>
      check('{ nothing invoices { nodes { one two three } } }')
    );

    expect(message.match(/Invoice has:/g)).toHaveLength(1);
    expect(message).not.toContain('Query has:');
    expect(message).toContain('get_schema');
  });

  it('holds variables to what the connection may send', () => {
    const source =
      'mutation ($blocks: [BlockContentInput!]) { patchArticle(id: "1", blocks: $blocks) { id } }';
    const send = (blocks: unknown[]) =>
      check(source, {
        kind: 'mutation',
        writeEnabled: true,
        variables: { blocks },
      });

    expect(() => send([{ title: { title: 'Hello' } }])).not.toThrow();
    expect(refusal(() => send([{ html: { html: '<script>' } }]))).toContain(
      '"html" is not defined by type "BlockContentInput"'
    );
  });

  it.each(['query', 'mutation'] as const)(
    'stops at the first wrong values of a long list in a %s and answers briefly',
    kind => {
      const started = performance.now();
      const message = refusal(() =>
        check(
          kind === 'query' ?
            'query($list: [String!]) { articles(filter: { tags: $list }, take: 1) { totalCount } }'
          : 'mutation($list: [String!]!) { createTag(tag: $list, type: Article) { id } }',
          {
            kind: kind as 'query',
            writeEnabled: true,
            variables: { list: Array.from({ length: 10_000 }, (_, i) => i) },
          }
        )
      );

      expect(performance.now() - started).toBeLessThan(2_000);
      expect(message.length).toBeLessThan(10_000);
    }
  );

  it('does not repeat a long wrong value in its answer', () => {
    const message = refusal(() =>
      check('query($take: Int) { articles(take: $take) { totalCount } }', {
        variables: { take: 'x'.repeat(100_000) },
      })
    );

    expect(message).toContain('$take');
    expect(message.length).toBeLessThan(2_000);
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
