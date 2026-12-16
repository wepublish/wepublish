import { buildSchema, GraphQLError, GraphQLObjectType } from 'graphql';
import { GraphqlExecutor } from './graphql-executor';
import { OperationRefused } from './operation-guard';

const schema = buildSchema(`
  type Query {
    """
    Who is asking.
    Second line.
    """
    whoami: String
    articles(take: Int): [Article!]!
    slow: String
    broken: String
    peers: [Peer!]!
  }
  type Mutation { rename(name: String!): String slowRename: String }
  type Subscription { ticks: Int }
  type Article { id: ID! title: String }
  type Peer { id: ID! token: String! }
`);

const fields = (type: GraphQLObjectType | null | undefined) =>
  type?.getFields() ?? {};

fields(schema.getQueryType())['whoami'].resolve = (_, __, ctx) =>
  ctx.req.user.user.email;
fields(schema.getQueryType())['articles'].resolve = (_, { take }) =>
  Array.from({ length: take ?? 3 }, (_, i) => ({
    id: `${i}`,
    title: `Article ${i}`,
  }));
fields(schema.getQueryType())['peers'].resolve = () => [
  { id: 'p1', token: 'peer-secret' },
];
fields(schema.getQueryType())['slow'].resolve = () =>
  new Promise(resolve => setTimeout(() => resolve('late'), 200));
fields(schema.getQueryType())['broken'].resolve = () => {
  throw new GraphQLError('Forbidden', {
    extensions: { secret: 'internal detail' },
  });
};
fields(schema.getMutationType())['rename'].resolve = (_, { name }) => name;
fields(schema.getMutationType())['slowRename'].resolve = () =>
  new Promise(resolve => setTimeout(() => resolve('late'), 200));

const session = { type: 'user', user: { id: 'u1', email: 'ada@example.com' } };

const executor = (overrides: Record<string, unknown> = {}) =>
  new GraphqlExecutor(schema, {
    writeEnabled: false,
    maxDepth: 10,
    maxComplexity: 1000,
    timeoutMs: 100,
    maxResponseBytes: 10_000,
    ...overrides,
  });

const run = (
  instance: GraphqlExecutor,
  kind: 'query' | 'mutation',
  source: string,
  scopes = ['mcp:read']
) =>
  instance.run({
    kind,
    source,
    variables: {},
    session: session as never,
    scopes,
  });

describe('GraphqlExecutor.run', () => {
  it('runs a query as the signed-in user', async () => {
    await expect(
      run(executor(), 'query', '{ whoami }').then(JSON.parse)
    ).resolves.toEqual({ data: { whoami: 'ada@example.com' } });
  });

  it('refuses a mutation while writing is off, before even parsing it', async () => {
    await expect(
      run(executor(), 'mutation', 'not even graphql', ['mcp:read', 'mcp:write'])
    ).rejects.toThrow(OperationRefused);
  });

  it('refuses a mutation without mcp:write, even with writing on', async () => {
    await expect(
      run(
        executor({ writeEnabled: true }),
        'mutation',
        'mutation { rename(name: "x") }'
      )
    ).rejects.toThrow(/mcp:write/);
  });

  it('runs a mutation with writing on and mcp:write', async () => {
    await expect(
      run(
        executor({ writeEnabled: true }),
        'mutation',
        'mutation { rename(name: "x") }',
        ['mcp:read', 'mcp:write']
      ).then(JSON.parse)
    ).resolves.toEqual({ data: { rename: 'x' } });
  });

  it('reports a mutation with its operation name and outcome, never its payload', async () => {
    const onMutation = vi.fn();

    await executor({ writeEnabled: true }).run({
      kind: 'mutation',
      source: 'mutation Rename($name: String!) { rename(name: $name) }',
      variables: { name: 'secret-value' },
      session: session as never,
      scopes: ['mcp:read', 'mcp:write'],
      onMutation,
    });

    expect(onMutation).toHaveBeenCalledOnce();
    expect(onMutation).toHaveBeenCalledWith({
      operationName: 'Rename',
      success: true,
    });
  });

  it('reports a mutation that ended in errors as failed', async () => {
    const onMutation = vi.fn();
    const failing = executor({ writeEnabled: true });

    await failing.run({
      kind: 'mutation',
      source: 'mutation { rename(name: "x") broken: rename(name: "y") }',
      variables: {},
      session: session as never,
      scopes: ['mcp:read', 'mcp:write'],
      onMutation,
    });
    expect(onMutation).toHaveBeenLastCalledWith({
      operationName: undefined,
      success: true,
    });

    fields(schema.getMutationType())['rename'].resolve = () => {
      throw new Error('nope');
    };

    try {
      await failing.run({
        kind: 'mutation',
        source: 'mutation Fail { rename(name: "x") }',
        variables: {},
        session: session as never,
        scopes: ['mcp:read', 'mcp:write'],
        onMutation,
      });
    } finally {
      fields(schema.getMutationType())['rename'].resolve = (_, { name }) =>
        name;
    }

    expect(onMutation).toHaveBeenLastCalledWith({
      operationName: 'Fail',
      success: false,
    });
  });

  it('does not report queries or refused mutations', async () => {
    const onMutation = vi.fn();

    await executor({ writeEnabled: true }).run({
      kind: 'query',
      source: '{ whoami }',
      variables: {},
      session: session as never,
      scopes: ['mcp:read', 'mcp:write'],
      onMutation,
    });
    await executor()
      .run({
        kind: 'mutation',
        source: 'mutation { rename(name: "x") }',
        variables: {},
        session: session as never,
        scopes: ['mcp:read', 'mcp:write'],
        onMutation,
      })
      .catch(() => undefined);

    expect(onMutation).not.toHaveBeenCalled();
  });

  it('refuses denied fields', async () => {
    await expect(
      run(executor(), 'query', '{ peers { token } }')
    ).rejects.toThrow('Cannot query field "token"');
  });

  it('runs denied fields for a connection with mcp:dangerous', async () => {
    const everything = ['mcp:read', 'mcp:write', 'mcp:dangerous'];
    const source = '{ peers { token } }';
    const writing = executor({ writeEnabled: true });

    await expect(
      run(writing, 'query', source, everything).then(JSON.parse)
    ).resolves.toEqual({ data: { peers: [{ token: 'peer-secret' }] } });
    await expect(
      run(writing, 'query', source, ['mcp:read', 'mcp:write'])
    ).rejects.toThrow('Cannot query field "token"');
  });

  it('refuses denied fields again once writing is switched off', async () => {
    await expect(
      run(executor(), 'query', '{ peers { token } }', [
        'mcp:read',
        'mcp:write',
        'mcp:dangerous',
      ])
    ).rejects.toThrow('Cannot query field "token"');
  });

  it('gives up after the timeout', async () => {
    await expect(run(executor(), 'query', '{ slow }')).rejects.toThrow(
      /100 ms/
    );
  });

  it('says that a mutation over the timeout may still have been applied', async () => {
    const onMutation = vi.fn();
    const message = await executor({ writeEnabled: true })
      .run({
        kind: 'mutation',
        source: 'mutation Slow { slowRename }',
        variables: {},
        session: session as never,
        scopes: ['mcp:read', 'mcp:write'],
        onMutation,
      })
      .catch((error: Error) => error.message);

    expect(message).toMatch(/100 ms/);
    expect(message).toMatch(/may still be applied/);
    expect(message).not.toMatch(/ask for less/i);
    await vi.waitFor(() =>
      expect(onMutation).toHaveBeenCalledWith({
        operationName: 'Slow',
        success: true,
      })
    );
  });

  it('passes errors on with message and path only', async () => {
    const result = JSON.parse(await run(executor(), 'query', '{ broken }'));

    expect(result.errors).toEqual([{ message: 'Forbidden', path: ['broken'] }]);
    expect(JSON.stringify(result)).not.toContain('internal detail');
  });

  it('cuts an answer that is too large and says how to ask for less', async () => {
    const text = await run(
      executor({ maxResponseBytes: 200 }),
      'query',
      '{ articles(take: 50) { id title } }'
    );

    expect(text.length).toBeLessThan(600);
    expect(text).toMatch(/truncated/i);
    expect(text).toMatch(/take/);
  });

  it.each([200, 201, 202, 203])(
    'never cuts a character in half at %i bytes',
    async maxResponseBytes => {
      const text = await run(
        executor({ maxResponseBytes, writeEnabled: true }),
        'mutation',
        `mutation { rename(name: "${'ü🙂'.repeat(100)}") }`,
        ['mcp:read', 'mcp:write']
      );

      expect(text).toMatch(/truncated/i);
      expect(text).not.toContain('\uFFFD');
    }
  );
});

describe('GraphqlExecutor.describe', () => {
  it('lists the query fields with the first line of their description', () => {
    const overview = executor().describe([], ['mcp:read']);

    expect(overview).toContain('whoami: String — Who is asking.');
    expect(overview).not.toContain('Second line');
    expect(overview).toContain('articles(take: Int): [Article!]!');
    expect(overview).not.toContain('rename');
    expect(overview).not.toContain('ticks');
  });

  it('lists mutations only for a connection that may write', () => {
    const writing = executor({ writeEnabled: true });

    expect(writing.describe([], ['mcp:read', 'mcp:write'])).toContain(
      'rename(name: String!): String'
    );
    expect(writing.describe([], ['mcp:read'])).not.toContain('rename');
  });

  it('prints the types asked for', () => {
    expect(executor().describe(['Article'], ['mcp:read'])).toContain(
      'type Article {\n  id: ID!\n  title: String\n}'
    );
  });

  it('does not know denied or missing types', () => {
    const text = executor().describe(['Nope', 'Peer'], ['mcp:read']);

    expect(text).toContain('Nope: no such type');
    expect(text).toContain('type Peer {\n  id: ID!\n}');
  });
});
