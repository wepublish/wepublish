import { buildSchema, GraphQLError, GraphQLObjectType } from 'graphql';
import { GraphqlExecutor } from '../graphql/graphql-executor';
import { McpConfig } from '../mcp.config';
import { VerifiedToken } from '../oauth/mcp-oauth.service';
import { toolContext } from './tool-context';

const schema = buildSchema(`
  type Query {
    found: String
    missing: String!
    gone: String!
    latest: String!
    partly: String
    forbidden: String!
    me: String
  }
  type Mutation { rename(name: String): String, fail: String! }
`);

const resolve = (
  type: GraphQLObjectType | null | undefined,
  resolvers: Record<string, () => unknown>
) =>
  Object.entries(resolvers).forEach(([name, resolver]) => {
    (type as GraphQLObjectType).getFields()[name].resolve = resolver;
  });

const failing = (message: string) => () => {
  throw new GraphQLError(message);
};

resolve(schema.getQueryType(), {
  found: () => 'yes',
  missing: failing('Article with id 1 was not found.'),
  gone: failing('Not Found'),
  latest: () => null,
  partly: failing('No such tag'),
  forbidden: failing('Forbidden'),
});
resolve(schema.getMutationType(), {
  rename: () => 'x',
  fail: failing('The newest revision is another one.'),
});

const onMutation = vi.fn();

const context = (overrides: Partial<VerifiedToken> = {}) =>
  toolContext({
    executor: new GraphqlExecutor(schema, {
      writeEnabled: true,
      maxDepth: 1,
      maxComplexity: 1,
      timeoutMs: 1000,
      maxResponseBytes: 10_000,
    }),
    config: {
      editorURL: 'https://editor.example.ch',
      websiteURL: 'https://example.ch',
    } as McpConfig,
    caller: {
      session: {
        user: { id: 'u1' },
        roles: [{ id: 'r', permissionIDs: ['CAN_GET_ARTICLE'] }],
      },
      scopes: ['mcp:read', 'mcp:write'],
      personalData: false,
      clientId: 'c',
      expiresAt: 0,
      ...overrides,
    } as unknown as VerifiedToken,
    onMutation,
  });

describe('toolContext', () => {
  it('answers with the data', async () => {
    await expect(context().ask('{ found }')).resolves.toEqual({
      data: { found: 'yes' },
      errors: [],
    });
  });

  it.each(['missing', 'gone', 'latest'])(
    'leaves out what does not exist: %s',
    async name => {
      const { data } = await context().ask(`{ ${name} }`);

      expect(data).toEqual({});
    }
  );

  it('answers with what there is if a part fails', async () => {
    const { data, errors } = await context().ask('{ found partly }');

    expect(data).toEqual({ found: 'yes', partly: null });
    expect(errors).toHaveLength(1);
  });

  it('refuses with the reason', async () => {
    await expect(context().ask('{ forbidden }')).rejects.toThrow(
      /lacks the permission/
    );
  });

  it('changes something only with the right to write', async () => {
    await expect(
      context().change('mutation { rename(name: "x") }')
    ).resolves.toMatchObject({ data: { rename: 'x' } });
    expect(onMutation).toHaveBeenCalledWith({
      mutations: ['rename'],
      success: true,
    });
    await expect(
      context({ scopes: ['mcp:read'] }).change('mutation { rename }')
    ).rejects.toThrow(/mcp:write/);
  });

  it('never takes a failed change for one that found nothing', async () => {
    await expect(context().change('mutation { fail }')).rejects.toThrow(
      /another one/
    );
  });

  it('knows the rights of the person', () => {
    expect(context().can({ id: 'CAN_GET_ARTICLE' })).toBe(true);
    expect(context().can({ id: 'CAN_GET_INVOICES' })).toBe(false);
  });
});
