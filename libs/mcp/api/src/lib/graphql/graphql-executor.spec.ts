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
    failing: String
    required: String!
    preview: String
    headers: [String!]!
    withoutPersonalData: Boolean
    peers: [Peer!]!
    invoice: Invoice
    unknownReader: String
    unknownReaders: String
    longAnswer: String
    readers(filter: UserFilter): Int
    missing(id: String!): String
    manyFailing: [Article]
  }
  type Mutation {
    rename(name: String!): String
    renameStrictly(name: String!): String!
    slowRename: String
    updateUserRole(id: String!): String
    deleteNavigation(id: String!): String
    deleteSubscription(id: String!): String
    updateUser(id: String!): SensitiveDataUser
  }
  type SensitiveDataUser { id: ID! email: String }
  input UserFilter { text: String, userRole: String }
  type Subscription { ticks: Int }
  type Article { id: ID! title: String }
  type Peer { id: ID! token: String! }
  type Invoice { id: ID! total: Int! mail: String! }
`);

const fields = (type: GraphQLObjectType | null | undefined) =>
  type?.getFields() ?? {};

fields(schema.getMutationType())['updateUserRole'].resolve = (_, { id }) => id;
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
fields(schema.getQueryType())['failing'].resolve = () => {
  throw new GraphQLError('No such tag', {
    extensions: { secret: 'internal detail' },
  });
};
fields(schema.getQueryType())['invoice'].resolve = () => ({
  id: 'i1',
  total: 1200,
  mail: 'reader@example.com',
});
fields(schema.getQueryType())['unknownReader'].resolve = () => {
  throw new GraphQLError('reader+news@mail.example.com has no address');
};
fields(schema.getQueryType())['unknownReaders'].resolve = () => {
  throw new GraphQLError('a@example.com and b@example.org are the same person');
};
fields(schema.getQueryType())['longAnswer'].resolve = () => {
  throw new GraphQLError(`${'x '.repeat(496)}anna.muster@example.com`);
};
fields(schema.getQueryType())['missing'].resolve = (_, { id }) => {
  throw new GraphQLError(`Article with id ${id} was not found.`);
};
fields(schema.getQueryType())['manyFailing'].resolve = () =>
  Array.from({ length: 200 }, () => new GraphQLError('a'.repeat(5_000)));
fields(schema.getQueryType())['required'].resolve = () => {
  throw new GraphQLError('No such tag');
};
fields(schema.getQueryType())['preview'].resolve = (_, __, ctx) =>
  ctx.req.headers.preview;
fields(schema.getQueryType())['headers'].resolve = (_, __, ctx) =>
  Object.keys(ctx.req.headers);
fields(schema.getQueryType())['withoutPersonalData'].resolve = (_, __, ctx) =>
  ctx.req.withoutPersonalData;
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

const answer = async (result: Promise<{ text: string }>) =>
  JSON.parse((await result).text);

const WRITE = ['mcp:read', 'mcp:write'];

const resolvers = [schema.getQueryType(), schema.getMutationType()]
  .flatMap(type => Object.values(fields(type)))
  .map(field => ({ field, resolve: field.resolve }));

afterEach(() => {
  for (const { field, resolve } of resolvers) {
    field.resolve = resolve;
  }
});

describe('GraphqlExecutor with personal data', () => {
  it.each([
    [undefined, true],
    [false, true],
    [true, false],
  ])(
    'tells the resolvers what the schema cannot say, personal data %s',
    async (personalData, withoutPersonalData) => {
      await expect(
        answer(ask('{ withoutPersonalData }', personalData))
      ).resolves.toEqual({ data: { withoutPersonalData } });
    }
  );

  const ask = (source: string, personalData?: boolean) =>
    executor().run({
      kind: 'query',
      source,
      variables: {},
      session: session as never,
      scopes: ['mcp:read'],
      personalData,
    });

  it('keeps it back unless it is told otherwise', async () => {
    await expect(ask('{ invoice { id total } }')).resolves.toMatchObject({
      text: '{"data":{"invoice":{"id":"i1","total":1200}}}',
    });
    await expect(ask('{ invoice { mail } }')).rejects.toThrow(
      'Cannot query field "mail"'
    );
    await expect(ask('{ invoice { mail } }', false)).rejects.toThrow(
      'Cannot query field "mail"'
    );
    const described = executor().describe({ types: ['Invoice'] }, ['mcp:read']);

    expect(described).not.toMatch(/^\s+mail:/m);
    expect(described).toContain(
      '# Left out here: mail. This is personal data, and the privacy mode is on.'
    );
  });

  it('hands it out once an admin switched the privacy mode off, side by side with clients that have it on', async () => {
    const shared = executor();
    const types = { types: ['Invoice'] };

    expect(shared.describe(types, ['mcp:read'], true)).toMatch(/^\s+mail:/m);
    expect(shared.describe(types, ['mcp:read'], false)).not.toMatch(
      /^\s+mail:/m
    );
    expect(shared.describe(types, ['mcp:read'], true)).toMatch(/^\s+mail:/m);
    await expect(ask('{ invoice { mail } }', true)).resolves.toMatchObject({
      text: '{"data":{"invoice":{"mail":"reader@example.com"}}}',
    });
  });

  it('takes email addresses out of error messages', async () => {
    await expect(answer(ask('{ unknownReader }'))).resolves.toMatchObject({
      errors: [{ message: '[email] has no address' }],
    });
    await expect(answer(ask('{ unknownReader }', true))).resolves.toMatchObject(
      { errors: [{ message: 'reader+news@mail.example.com has no address' }] }
    );
    await expect(answer(ask('{ unknownReaders }'))).resolves.toMatchObject({
      errors: [{ message: '[email] and [email] are the same person' }],
    });
  });

  it('takes out an email address too where a long message is cut', async () => {
    const { errors } = await answer(ask('{ longAnswer }'));

    expect(errors[0].message).not.toContain('anna');
  });
});

describe('GraphqlExecutor.run', () => {
  it('runs a query as the signed-in user', async () => {
    await expect(
      answer(run(executor(), 'query', '{ whoami }'))
    ).resolves.toEqual({ data: { whoami: 'ada@example.com' } });
  });

  it('refuses a mutation while writing is off, before even parsing it', async () => {
    await expect(
      run(executor(), 'mutation', 'not even graphql', ['mcp:read', 'mcp:write'])
    ).rejects.toThrow('Writing is switched off');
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
      answer(
        run(
          executor({ writeEnabled: true }),
          'mutation',
          'mutation { rename(name: "x") }',
          WRITE
        )
      )
    ).resolves.toEqual({ data: { rename: 'x' } });
  });

  it.each([
    '3f0b6c1e-7a51-4b0c-9a55-0d9f3c1f2a10',
    'clx4k2p1c0000qzrmn831i7rn',
  ])('takes the ids of the other tools as they are: %s', async id => {
    const missing = (source: string, variables = {}) =>
      answer(
        executor().run({
          kind: 'query',
          source,
          variables,
          session: session as never,
          scopes: ['mcp:read'],
        })
      ).then(({ errors }) => errors[0].message);
    const plain = `Article with id ${id} was not found.`;

    expect(await missing(`{ missing(id: "article:${id}") }`)).toBe(plain);
    expect(
      await missing('query ($id: String!) { missing(id: $id) }', {
        id: `article:${id}`,
      })
    ).toBe(plain);
    expect(await missing(`{ missing(id: "See article:${id}") }`)).toBe(
      `Article with id See article:${id} was not found.`
    );
  });

  it('leaves everything else in the variables as it is', async () => {
    const seen: unknown[] = [];
    fields(schema.getQueryType())['readers'].resolve = (_, args) => {
      seen.push(args.filter.text);

      return 0;
    };

    for (const text of ['tag:Politik', 'Read article:x', '']) {
      await executor().run({
        kind: 'query',
        source: 'query ($filter: UserFilter) { readers(filter: $filter) }',
        variables: { filter: { text } },
        session: session as never,
        scopes: ['mcp:read'],
        personalData: true,
      });
    }

    expect(seen).toEqual(['tag:Politik', 'Read article:x', '']);
  });

  it('reports a mutation with what it ran and its outcome, never its payload', async () => {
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
      mutations: ['rename'],
      success: true,
    });
  });

  it('reports every mutation by its own name, whatever the document calls it', async () => {
    const onMutation = vi.fn();

    await executor({ writeEnabled: true, timeoutMs: 5_000 }).run({
      kind: 'mutation',
      source: `
        mutation harmless {
          readOnly: rename(name: "x")
          ...More
          ... on Mutation { again: rename(name: "z") }
        }
        fragment More on Mutation { slowRename }
      `,
      variables: {},
      session: session as never,
      scopes: ['mcp:read', 'mcp:write'],
      onMutation,
    });

    expect(onMutation).toHaveBeenCalledWith({
      mutations: ['rename', 'slowRename', 'rename'],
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
      mutations: ['rename', 'rename'],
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
      mutations: ['rename'],
      success: false,
    });
  });

  it('answers as an error when a mutation failed, also next to one that worked', async () => {
    const rename = fields(schema.getMutationType())['rename'];
    const { resolve } = rename;
    rename.resolve = (_, { name }) => {
      if (name === 'bad') {
        throw new GraphQLError('No such name');
      }

      return name;
    };

    try {
      const { text, isError } = await run(
        executor({ writeEnabled: true }),
        'mutation',
        'mutation { good: rename(name: "x") bad: rename(name: "bad") }',
        WRITE
      );

      expect(isError).toBe(true);
      expect(JSON.parse(text)).toMatchObject({
        errors: [{ message: 'No such name', path: ['bad'] }],
        data: { good: 'x', bad: null },
      });
    } finally {
      rename.resolve = resolve;
    }
  });

  it('says which fields ran when GraphQL drops the whole answer for one that failed', async () => {
    const renamed = vi.fn();
    fields(schema.getMutationType())['renameStrictly'].resolve = (
      _,
      { name }
    ) => {
      if (name === 'bad') {
        throw new GraphQLError('No such name');
      }

      renamed(name);

      return name;
    };

    const { text, isError } = await run(
      executor({ writeEnabled: true }),
      'mutation',
      'mutation { first: renameStrictly(name: "x") ...Second bad: renameStrictly(name: "bad") last: renameStrictly(name: "z") } fragment Second on Mutation { second: renameStrictly(name: "y") }',
      WRITE
    );

    expect(isError).toBe(true);
    expect(renamed.mock.calls).toEqual([['x'], ['y']]);
    expect(JSON.parse(text)).toEqual({
      errors: [{ message: 'No such name', path: ['bad'] }],
      note: 'GraphQL shows no data when a field of a mutation fails like bad, but first and second ran before it and are done. last did not run. Send again only what failed or did not run.',
      data: null,
    });
  });

  it('adds no note when nothing ran before the field that failed', async () => {
    fields(schema.getMutationType())['renameStrictly'].resolve = () => {
      throw new GraphQLError('No such name');
    };

    const { text } = await run(
      executor({ writeEnabled: true }),
      'mutation',
      'mutation { bad: renameStrictly(name: "bad") rename(name: "x") }',
      WRITE
    );

    expect(JSON.parse(text)).toEqual({
      errors: [{ message: 'No such name', path: ['bad'] }],
      data: null,
    });
  });

  it.each([true, false])(
    'answers quickly and briefly when an error repeats what was sent, personal data %s',
    async personalData => {
      const started = performance.now();
      const { text } = await executor({ maxResponseBytes: 1_000_000 }).run({
        kind: 'query',
        source: 'query($id: String!) { missing(id: $id) manyFailing { id } }',
        variables: { id: 'a'.repeat(80_000) },
        session: session as never,
        scopes: ['mcp:read'],
        personalData,
      });

      expect(performance.now() - started).toBeLessThan(4_000);
      expect(JSON.parse(text).errors[0].message).toMatch(
        /^Article with id aaa/
      );
      expect(text.length).toBeLessThan(200_000);
    }
  );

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

  it('runs a risky mutation only for a connection with mcp:dangerous', async () => {
    const source = 'mutation { updateUserRole(id: "editor") }';
    const writing = executor({ writeEnabled: true });

    await expect(
      answer(run(writing, 'mutation', source, [...WRITE, 'mcp:dangerous']))
    ).resolves.toEqual({ data: { updateUserRole: 'editor' } });
    await expect(
      run(writing, 'mutation', source, ['mcp:read', 'mcp:write'])
    ).rejects.toThrow('Cannot query field "updateUserRole"');
  });

  it('refuses secrets even for a connection with mcp:dangerous', async () => {
    await expect(
      run(executor({ writeEnabled: true }), 'query', '{ peers { token } }', [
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
        mutations: ['slowRename'],
        success: true,
      })
    );
  });

  it('passes errors on with message and path only', async () => {
    const result = await answer(run(executor(), 'query', '{ failing }'));

    expect(result.errors).toEqual([
      { message: 'No such tag', path: ['failing'] },
    ]);
    expect(JSON.stringify(result)).not.toContain('internal detail');
  });

  it('leaves the server code out of a database error', async () => {
    fields(schema.getQueryType())['failing'].resolve = () => {
      throw new Error(
        [
          '',
          'Invalid `this.prisma.article.findMany()` invocation in',
          '/app/dist/apps/api-example/main.js:64135:37',
          '',
          '  64132 this.prisma.article.count({',
          '→ 64135 this.prisma.article.findMany({',
          '          skip: -5',
          '',
          'AssertionError("Invalid value for skip argument: Value can only be positive, found: -5")',
        ].join('\n')
      );
    };
    const result = await answer(run(executor(), 'query', '{ failing }'));

    expect(result.errors).toEqual([
      {
        message:
          'AssertionError("Invalid value for skip argument: Value can only be positive, found: -5")',
        path: ['failing'],
      },
    ]);
  });

  it('puts errors first, so a long answer does not push them out', async () => {
    const { text } = await run(executor(), 'query', '{ whoami broken }');

    expect(text.indexOf('"errors"')).toBeLessThan(text.indexOf('"data"'));
  });

  it('explains missing rights, so the model tells the user instead of trying again', async () => {
    const { errors } = await answer(run(executor(), 'query', '{ broken }'));

    expect(errors[0].message).toMatch(/^Forbidden.*permission.*do not retry/i);
  });

  it('is an error only if nothing came back', async () => {
    await expect(
      run(executor(), 'query', '{ whoami broken }')
    ).resolves.toMatchObject({ isError: false });
    await expect(
      run(executor(), 'query', '{ required }')
    ).resolves.toMatchObject({ isError: true });
  });

  it('asks for drafts like the editor does', async () => {
    await expect(
      answer(run(executor(), 'query', '{ preview }'))
    ).resolves.toEqual({ data: { preview: 'preview' } });
  });

  it('tells the resolvers nothing else about the request, its token least of all', async () => {
    await expect(
      answer(run(executor(), 'query', '{ headers }'))
    ).resolves.toEqual({ data: { headers: ['preview'] } });
  });

  it('cuts an answer that is too large and says how to ask for less', async () => {
    const { text } = await run(
      executor({ maxResponseBytes: 200 }),
      'query',
      '{ articles(take: 50) { id title } }'
    );

    expect(text.length).toBeLessThan(600);
    expect(JSON.parse(text).truncated).toMatch(
      /^Too long, so something is missing\. articles: the first \d+ of 50 entries, cannot be paged\. Or ask for fewer fields\.$/
    );
  });

  it('describes the schema only as far as the answer limit goes', () => {
    const question = {
      fields: ['articles', 'whoami', 'slow', 'broken', 'failing'],
    };
    const whole = executor().describe(question, ['mcp:read']);
    const text = executor({ maxResponseBytes: 250 }).describe(question, [
      'mcp:read',
    ]);

    expect(whole).not.toMatch(/Not described here/);
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(250);
    expect(text).toMatch(
      /\n# Not described here, the answer would be too long: whoami, slow, broken, failing\. Ask for them in another call\.$/
    );
  });

  it.each([200, 201, 202, 203])(
    'never cuts a character in half at %i bytes',
    async maxResponseBytes => {
      const { text } = await run(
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

describe('GraphqlExecutor, running at once', () => {
  it('runs only so many operations of a person at once and keeps the rest waiting', async () => {
    const instance = executor({ timeoutMs: 1000, maxRunningPerUser: 2 });
    let most = 0;
    let running = 0;
    fields(schema.getQueryType())['slow'].resolve = async () => {
      most = Math.max(most, ++running);
      await new Promise(resolve => setTimeout(resolve, 20));
      running--;

      return 'late';
    };

    const answers = await Promise.all(
      Array.from({ length: 6 }, () => run(instance, 'query', '{ slow }'))
    );

    expect(answers).toHaveLength(6);
    expect(most).toBe(2);
  });

  it('never starts what waited too long, and says so', async () => {
    const instance = executor({
      timeoutMs: 50,
      maxRunningPerUser: 1,
      writeEnabled: true,
    });
    let started = 0;
    fields(schema.getMutationType())['slowRename'].resolve = () => {
      started++;

      return new Promise(resolve => setTimeout(() => resolve('late'), 300));
    };
    const mutate = () =>
      run(instance, 'mutation', 'mutation { slowRename }', WRITE).catch(
        (error: Error) => error.message
      );

    const [first, second] = await Promise.all([mutate(), mutate()]);

    expect(first).toMatch(/may still be applied/);
    expect(second).toMatch(/not started/);
    expect(started).toBe(1);
  });
});

describe('GraphqlExecutor, asked by a tool of this library', () => {
  const ask = (source: string, scopes = ['mcp:read'], kind = 'query') =>
    executor({ maxComplexity: 3, maxDepth: 1, maxResponseBytes: 10 }).ask({
      kind: kind as 'query',
      source,
      variables: {},
      session: session as never,
      scopes,
    });

  it('answers with all of the data, whatever the limits for the AI are', async () => {
    const { data, errors } = await ask('{ articles(take: 50) { id title } }');

    expect((data as { articles: unknown[] }).articles).toHaveLength(50);
    expect(errors).toEqual([]);
  });

  it('answers with the errors next to what did work', async () => {
    const { data, errors } = await ask('{ whoami broken }');

    expect(data).toEqual({ whoami: 'ada@example.com', broken: null });
    expect(errors).toEqual([
      { message: expect.stringMatching(/^Forbidden: /), path: ['broken'] },
    ]);
  });

  it.each([
    ['{ peers { id token } }', 'query'],
    ['mutation { rename(name: "x") }', 'mutation'],
    ['{ __schema { types { name } } }', 'query'],
  ])('checks %s like one of the AI', async (source, kind) => {
    await expect(ask(source, ['mcp:read'], kind)).rejects.toThrow(
      OperationRefused
    );
  });
});

describe('GraphqlExecutor: why something is not available', () => {
  const DANGEROUS = [...WRITE, 'mcp:dangerous'];
  const instance = executor({ writeEnabled: true });
  const refusal = (
    kind: 'query' | 'mutation',
    source: string,
    {
      scopes = WRITE,
      personalData = false,
      variables = {},
    }: {
      scopes?: string[];
      personalData?: boolean;
      variables?: Record<string, unknown>;
    } = {}
  ) =>
    instance
      .run({
        kind,
        source,
        variables,
        session: session as never,
        scopes,
        personalData,
      })
      .then(
        ({ text }) => `ran: ${text}`,
        ({ message }: Error) => message
      );

  it('names the privacy mode', async () => {
    await expect(refusal('query', '{ invoice { id mail } }')).resolves.toMatch(
      /^Cannot query field "mail".*\nThis is personal data.*privacy mode is on/
    );
  });

  it('names the level', async () => {
    await expect(
      refusal('mutation', 'mutation { updateUserRole(id: "1") }')
    ).resolves.toMatch(
      /^Cannot query field "updateUserRole".*\nThis needs the level for dangerous actions/
    );
  });

  it('does not point to something else that is allowed', async () => {
    const message = await refusal(
      'mutation',
      'mutation { deleteSubscription(id: "1") }'
    );

    expect(message).toMatch(
      /^Cannot query field "deleteSubscription".*\nThis needs the level for dangerous actions/
    );
    expect(message).not.toMatch(/Did you mean|deleteNavigation/);
  });

  it('still points to the right name after a typing error', async () => {
    await expect(
      refusal('mutation', 'mutation { deleteNavigatoin(id: "1") }')
    ).resolves.toMatch(/Did you mean "deleteNavigation"/);
  });

  it('names both', async () => {
    await expect(
      refusal('mutation', 'mutation { updateUser(id: "1") { id email } }')
    ).resolves.toMatch(/level for dangerous actions.*privacy mode/);
  });

  it('does not promise what no connection gets', async () => {
    for (const scopes of [WRITE, DANGEROUS]) {
      await expect(
        refusal('query', '{ peers { id token } }', {
          scopes,
          personalData: true,
        })
      ).resolves.toMatch(
        /^Cannot query field "token".*\nThis is never available/
      );
    }
  });

  it('looks at the variables too', async () => {
    const source = 'query Q($filter: UserFilter) { readers(filter: $filter) }';

    await expect(
      refusal('query', source, { variables: { filter: { text: 'Ada' } } })
    ).resolves.toMatch(/"text".*\nThis is personal data/);
  });

  it('says nothing about what does not exist', async () => {
    const message = await refusal('query', '{ articles { nothing } }');

    expect(message).toMatch(/^Cannot query field "nothing"/);
    expect(message).not.toMatch(/privacy|level|never|Tell the person/);
  });

  it('says it for names that get_schema is asked for', () => {
    const describe = (question: object, scopes = WRITE, personalData = false) =>
      instance.describe(question, scopes, personalData);

    expect(describe({ fields: ['updateUserRole'] })).toMatch(
      /^# updateUserRole: This needs the level for dangerous actions/
    );
    expect(describe({ fields: ['rename'] }, ['mcp:read'])).toMatch(
      /^# rename: This connection may only read/
    );
    expect(describe({ fields: ['updateUserRole'] }, ['mcp:read'])).toMatch(
      /^# updateUserRole: This needs the level for dangerous actions/
    );
    expect(executor().describe({ fields: ['rename'] }, ['mcp:read'])).toMatch(
      /^# rename: This is never available/
    );
    expect(describe({ fields: ['nothing'] })).toMatch(/no such field/);
    expect(describe({ types: ['Nothing'] })).toMatch(/no such type/);
    expect(describe({ fields: ['updateUserRole'] }, DANGEROUS)).toMatch(
      /^type Mutation/
    );
  });
});
