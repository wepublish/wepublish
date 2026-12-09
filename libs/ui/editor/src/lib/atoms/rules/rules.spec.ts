import {
  idCodec,
  relatedIdsCodec,
  RuleNode,
  rulesToWhere,
  ruleValues,
  whereToRules,
  withLabels,
  withoutValues,
} from './rules';

const codecs = [relatedIdsCodec('tags'), idCodec('id')];

const withoutKeys = (node: RuleNode | null) =>
  JSON.parse(
    JSON.stringify(node, (key, value) => (key === 'key' ? undefined : value))
  );

const condition = (field: string, operator: string, values: string[]) => ({
  kind: 'condition',
  field,
  operator,
  values,
});

const group = (combinator: string, children: unknown[]) => ({
  kind: 'group',
  combinator,
  children,
});

describe('relatedIdsCodec', () => {
  const tags = relatedIdsCodec('tags');

  it('writes a condition the way Prisma filters a relation', () => {
    expect(tags.toWhere('some', ['a', 'b'])).toEqual({
      tags: { some: { id: { in: ['a', 'b'] } } },
    });
    expect(tags.toWhere('none', ['c'])).toEqual({
      tags: { none: { id: { in: ['c'] } } },
    });
  });

  it('reads both sides of a relation filter', () => {
    expect(
      tags.fromWhere({
        some: { id: { in: ['a'], equals: 'b' } },
        none: { id: { in: ['c'] } },
      })
    ).toEqual([
      { operator: 'some', values: ['b', 'a'] },
      { operator: 'none', values: ['c'] },
    ]);
  });
});

describe('idCodec', () => {
  const id = idCodec('id');

  it('writes in and notIn', () => {
    expect(id.toWhere('in', ['a'])).toEqual({ id: { in: ['a'] } });
    expect(id.toWhere('notIn', ['b'])).toEqual({ id: { notIn: ['b'] } });
  });

  it('reads equals as one of', () => {
    expect(id.fromWhere({ equals: 'a', in: ['b'], notIn: ['c'] })).toEqual([
      { operator: 'in', values: ['a', 'b'] },
      { operator: 'notIn', values: ['c'] },
    ]);
  });
});

describe('whereToRules', () => {
  it('starts with an empty "all of" group when there are no rules', () => {
    expect(withoutKeys(whereToRules(null, codecs))).toEqual(group('AND', []));
  });

  it('reads a top-level OR as an "any of" group', () => {
    expect(
      withoutKeys(
        whereToRules(
          {
            OR: [
              { tags: { some: { id: { in: ['a'] } } } },
              { id: { in: ['x'] } },
            ],
          },
          codecs
        )
      )
    ).toEqual(
      group('OR', [
        condition('tags', 'some', ['a']),
        condition('id', 'in', ['x']),
      ])
    );
  });

  it('nests groups the way they were written', () => {
    expect(
      withoutKeys(
        whereToRules(
          {
            AND: [
              { tags: { some: { id: { in: ['a'] } } } },
              { NOT: [{ tags: { some: { id: { in: ['b'] } } } }] },
            ],
          },
          codecs
        )
      )
    ).toEqual(
      group('AND', [
        condition('tags', 'some', ['a']),
        group('NOT', [condition('tags', 'some', ['b'])]),
      ])
    );
  });

  it('reads several fields of one rule as an "all of" group', () => {
    expect(
      withoutKeys(
        whereToRules(
          {
            tags: { some: { id: { in: ['a'] } } },
            id: { in: ['x'] },
            OR: [{ id: { in: ['y'] } }, { id: { in: ['z'] } }],
          },
          codecs
        )
      )
    ).toEqual(
      group('AND', [
        condition('tags', 'some', ['a']),
        condition('id', 'in', ['x']),
        group('OR', [
          condition('id', 'in', ['y']),
          condition('id', 'in', ['z']),
        ]),
      ])
    );
  });

  it('ignores fields it does not know', () => {
    expect(
      withoutKeys(whereToRules({ authors: { some: {} } }, codecs))
    ).toEqual(group('AND', []));
  });
});

describe('rulesToWhere', () => {
  const roundTrip = (where: object) =>
    rulesToWhere(whereToRules(where, codecs), codecs);

  it('gives back the rules it read', () => {
    const examples = [
      {
        OR: [{ tags: { some: { id: { in: ['a'] } } } }, { id: { in: ['x'] } }],
      },
      {
        AND: [
          { tags: { some: { id: { in: ['a'] } } } },
          { NOT: [{ tags: { some: { id: { in: ['b'] } } } }] },
        ],
      },
      { NOT: [{ id: { notIn: ['x'] } }] },
      { tags: { none: { id: { in: ['a'] } } } },
    ];

    examples.forEach(where => expect(roundTrip(where)).toEqual(where));
  });

  it('leaves out conditions without values and the groups they leave empty', () => {
    expect(
      rulesToWhere(
        {
          kind: 'group',
          key: 'root',
          combinator: 'AND',
          children: [
            {
              kind: 'condition',
              key: '1',
              field: 'tags',
              operator: 'some',
              values: [],
            },
            {
              kind: 'group',
              key: '2',
              combinator: 'NOT',
              children: [
                {
                  kind: 'condition',
                  key: '3',
                  field: 'id',
                  operator: 'in',
                  values: [],
                },
              ],
            },
            {
              kind: 'condition',
              key: '4',
              field: 'id',
              operator: 'in',
              values: ['x'],
            },
          ],
        },
        codecs
      )
    ).toEqual({ id: { in: ['x'] } });
  });

  it('gives no rules for an empty tree', () => {
    expect(rulesToWhere(whereToRules(null, codecs), codecs)).toBeNull();
  });
});

describe('ruleValues and withoutValues', () => {
  const rules = whereToRules(
    {
      AND: [
        { tags: { some: { id: { in: ['a', 'b'] } } } },
        { NOT: [{ tags: { some: { id: { in: ['a'] } } } }] },
        { id: { in: ['x'] } },
      ],
    },
    codecs
  );

  it('collects the values of every field once', () => {
    expect(ruleValues(rules)).toEqual({ tags: ['a', 'b'], id: ['x'] });
  });

  it('drops missing values, and the conditions and groups they leave empty', () => {
    expect(
      withoutKeys(withoutValues(rules, { tags: ['a'], id: ['x'] }))
    ).toEqual(group('AND', [condition('tags', 'some', ['b'])]));
  });
});

describe('withLabels', () => {
  it('puts the known names next to the values of each condition', () => {
    const rules = whereToRules(
      {
        OR: [
          { tags: { some: { id: { in: ['a', 'b'] } } } },
          { id: { in: ['x'] } },
        ],
      },
      codecs
    );

    const [tags, ids] = withLabels(rules, {
      tags: { a: 'Politik' },
      id: { x: 'Ein Artikel' },
    }).children;

    expect(tags).toMatchObject({ labels: { a: 'Politik' } });
    expect(ids).toMatchObject({ labels: { x: 'Ein Artikel' } });
  });
});
