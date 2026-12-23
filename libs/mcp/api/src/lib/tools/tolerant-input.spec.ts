import { tolerantInput } from './tolerant-input';

const schema = tolerantInput<Record<string, unknown>>({
  type: 'object',
  properties: {
    query: { type: 'string', maxLength: 10 },
    type: { type: 'string', enum: ['article', 'page'] },
    page: { type: 'integer', minimum: 1 },
    names: { type: 'array', items: { type: 'string' } },
    edits: {
      type: 'array',
      items: {
        type: 'object',
        properties: { find: { type: 'string' } },
        required: ['find'],
        additionalProperties: false,
      },
    },
    variables: { type: 'object' },
  },
  required: ['query'],
  additionalProperties: false,
});

const read = async (input: unknown) => {
  const result = await schema['~standard'].validate(input);

  return result.issues ?
      { issue: result.issues.map(({ message }) => message).join(' ') }
    : { value: result.value };
};

describe('tolerantInput', () => {
  it.each([
    [
      { query: 'a', page: '2' },
      { query: 'a', page: 2 },
    ],
    [
      { query: 'a', page: 2.0 },
      { query: 'a', page: 2 },
    ],
    [{ query: 'a', type: null, page: null, names: null }, { query: 'a' }],
    [{ query: 'a', type: '' }, { query: 'a' }],
    [{ query: '' }, { query: '' }],
    [
      { query: 'a', type: 'Article' },
      { query: 'a', type: 'article' },
    ],
    [{ query: 7 }, { query: '7' }],
    [
      { query: 'a', names: 'x' },
      { query: 'a', names: ['x'] },
    ],
    [
      { query: 'a', names: '["x","y"]' },
      { query: 'a', names: ['x', 'y'] },
    ],
    [
      { query: 'a', names: '[Foto] x' },
      { query: 'a', names: ['[Foto] x'] },
    ],
    [
      { query: 'a', edits: '[{"find":"x"}]' },
      { query: 'a', edits: [{ find: 'x' }] },
    ],
    [
      { query: 'a', edits: { find: 'x' } },
      { query: 'a', edits: [{ find: 'x' }] },
    ],
    [
      { query: 'a', variables: '{"id":"1","n":null}' },
      { query: 'a', variables: { id: '1', n: null } },
    ],
    [
      { query: 'a', variables: { id: null, take: '3' } },
      { query: 'a', variables: { id: null, take: '3' } },
    ],
  ])('reads %j', async (input, value) => {
    expect(await read(input)).toEqual({ value });
  });

  it.each([
    [{}, /query/],
    [undefined, /query/],
    [{ query: null }, /query/],
    [{ query: 'a', type: 'video' }, /type.*article, page/],
    [{ query: 'a', page: 'two' }, /page/],
    [{ query: 'a', page: 0 }, /page/],
    [{ query: 'a', variables: 'no json' }, /variables/],
    [{ query: 'a', limit: 5, order: 'x' }, /limit, order.*query, type, page/],
    [{ query: 'a', edits: [{ fnd: 'x' }] }, /edits/],
    [{ query: 'a'.repeat(11) }, /query/],
  ])('refuses %j and names the argument', async (input, issue) => {
    expect((await read(input)).issue).toMatch(issue);
  });

  it('fills in the default of a required argument left out', async () => {
    const searching = tolerantInput<Record<string, unknown>>({
      type: 'object',
      properties: {
        query: { type: 'string', default: '' },
        type: { type: 'string' },
      },
      required: ['query'],
      additionalProperties: false,
    });

    expect(await searching['~standard'].validate({ type: 'event' })).toEqual({
      value: { query: '', type: 'event' },
    });
    expect(
      await searching['~standard'].validate({ query: null, type: 'event' })
    ).toEqual({ value: { query: '', type: 'event' } });
  });

  it('shows the schema as it is', () => {
    const { properties } = schema['~standard'].jsonSchema.input({
      target: 'draft-2020-12',
    }) as { properties: Record<string, unknown> };

    expect(Object.keys(properties)).toContain('query');
  });
});
