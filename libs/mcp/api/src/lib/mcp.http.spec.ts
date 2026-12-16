import {
  BadRequestException,
  Global,
  type INestApplication,
  Module,
} from '@nestjs/common';
import { GraphQLSchemaHost } from '@nestjs/graphql';
import { NodeAdapter, type NodeRequest } from '@nestjs/platform-node';
import { json } from '@nestjs/platform-node/body-parser/body-parser.js';
import { Test } from '@nestjs/testing';
import assert from 'node:assert';
import { McpAccess, PrismaClient } from '@prisma/client';
import { AuditLogModule, AuditLogService } from '@wepublish/audit-log/api';
import {
  AuthenticationModule,
  AuthenticationService,
  AuthSession,
  AuthSessionType,
} from '@wepublish/authentication/api';
import { DistributedCounters } from '@wepublish/dragonfly/api';
import { PrismaModule } from '@wepublish/nest-modules';
import { buildSchema, GraphQLError, GraphQLObjectType } from 'graphql';
import { createServer, type AddressInfo } from 'node:net';
import { McpClientService } from './clients/mcp-client.service';
import { McpModule } from './mcp.module';
import { McpOAuthService } from './oauth/mcp-oauth.service';
import { sha256 } from './oauth/oauth-adapter';
import { memoryPrisma, MemoryPrisma } from './testing/memory-prisma';
import { basic, CookieBrowser, pkce } from './testing/oauth-test-client';

const EDITOR_URL = 'https://editor.example';
const REDIRECT_URI = 'https://client.example/callback';

const schema = buildSchema(`
  type Query {
    me: String
    users: [User!]!
    peers: [Peer!]!
  }
  type Mutation {
    renameMe(name: String!): String
    createApiToken(name: String!): String
  }
  type User { id: ID! email: String }
  type Peer { id: ID! name: String token: String! }
`);

type Ctx = {
  req: { user: AuthSession & { roles: { permissionIDs: string[] }[] } };
};
const fieldsOf = (type: GraphQLObjectType | null | undefined) =>
  type?.getFields() ?? {};

fieldsOf(schema.getQueryType())['me'].resolve = (_, __, ctx: Ctx) =>
  ctx.req.user.type === AuthSessionType.User ? ctx.req.user.user.email : null;
// stands in for a resolver behind @Permissions(CanGetUsers)
fieldsOf(schema.getQueryType())['users'].resolve = (_, __, ctx: Ctx) => {
  if (
    !ctx.req.user.roles.some(role =>
      role.permissionIDs.includes('CAN_GET_USERS')
    )
  ) {
    throw new GraphQLError('Forbidden');
  }

  return [{ id: 'u1', email: 'someone@example.com' }];
};
fieldsOf(schema.getQueryType())['peers'].resolve = () => [
  { id: 'p1', name: 'Peer', token: 'peer-secret' },
];
fieldsOf(schema.getMutationType())['renameMe'].resolve = (_, { name }) => name;
fieldsOf(schema.getMutationType())['createApiToken'].resolve = () =>
  'api-secret';

async function freePort() {
  const server = createServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise(resolve => server.close(resolve));

  return port;
}

async function seed(prisma: MemoryPrisma) {
  await prisma.userRole.create({
    data: {
      id: 'editor',
      permissionIDs: ['CAN_LOGIN_EDITOR', 'CAN_GET_USERS'],
    },
  });
  await prisma.userRole.create({
    data: { id: 'login-only', permissionIDs: ['CAN_LOGIN_EDITOR'] },
  });

  for (const [id, roleIDs] of [
    ['ada', ['editor']],
    ['bob', ['login-only']],
    ['eve', []],
  ] as const) {
    await prisma.user.create({
      data: {
        id,
        email: `${id}@example.com`,
        active: true,
        roleIDs,
        password: `$argon2id$v=19$${id}`,
        totpSecret: null,
      },
    });
  }
}

const sessionOf = (userId: string) =>
  ({
    type: AuthSessionType.User,
    id: 'editor-session',
    user: { id: userId },
    roles: [],
    restricted: false,
  }) as unknown as AuthSession;

async function startInstance({
  writeEnabled,
  rateLimit = 10_000,
  tokenRateLimit = rateLimit,
  maxAccess = McpAccess.dangerous,
}: {
  writeEnabled: boolean;
  rateLimit?: number;
  tokenRateLimit?: number;
  maxAccess?: McpAccess;
}) {
  const port = await freePort();
  const host = `http://127.0.0.1:${port}`;

  vi.stubEnv('HOST_URL', host);
  vi.stubEnv('EDITOR_URL', EDITOR_URL);
  vi.stubEnv('APP_SECRET_KEY', 'a-test-secret-of-sufficient-length');
  vi.stubEnv('MCP_WRITE_ENABLED', String(writeEnabled));
  vi.stubEnv('MCP_RATE_LIMIT_PER_MINUTE', String(rateLimit));
  vi.stubEnv('MCP_OAUTH_RATE_LIMIT_PER_MINUTE', String(rateLimit));
  vi.stubEnv('MCP_OAUTH_TOKEN_RATE_LIMIT_PER_MINUTE', String(tokenRateLimit));

  const prisma = memoryPrisma();
  await seed(prisma);
  const audit = { record: vi.fn().mockResolvedValue(undefined) };

  @Global()
  @Module({
    providers: [{ provide: PrismaClient, useValue: prisma }],
    exports: [PrismaClient],
  })
  class FakePrismaModule {}

  @Module({
    providers: [
      {
        provide: AuthenticationService,
        useValue: {
          sessionRestriction: async ({
            user,
          }: {
            user: { roleIDs: string[] };
          }) => ({
            placeholderEmail: false,
            restricted: false,
            roles: prisma.userRole.rows.filter(role =>
              user.roleIDs.includes(role['id'] as string)
            ),
          }),
        },
      },
    ],
    exports: [AuthenticationService],
  })
  class FakeAuthenticationModule {}

  @Module({
    providers: [{ provide: AuditLogService, useValue: audit }],
    exports: [AuditLogService],
  })
  class FakeAuditLogModule {}

  @Global()
  @Module({
    providers: [
      { provide: GraphQLSchemaHost, useValue: { schema } },
      {
        provide: DistributedCounters,
        useValue: { increment: async () => ({ status: 'not-configured' }) },
      },
    ],
    exports: [GraphQLSchemaHost, DistributedCounters],
  })
  class FakeInfrastructureModule {}

  const module = await Test.createTestingModule({
    imports: [FakeInfrastructureModule, McpModule],
  })
    .overrideModule(PrismaModule)
    .useModule(FakePrismaModule)
    .overrideModule(AuthenticationModule)
    .useModule(FakeAuthenticationModule)
    .overrideModule(AuditLogModule)
    .useModule(FakeAuditLogModule)
    .compile();

  const app: INestApplication = module.createNestApplication(
    new NodeAdapter(),
    { bodyParser: false }
  );
  // as main.ts does: oidc-provider reads its own bodies
  const parseJson = json();
  app.use((req: NodeRequest, res: never, next: () => void) =>
    req.url?.startsWith('/oauth') ? next() : parseJson(req, res, next)
  );
  await app.listen(port, '127.0.0.1');

  const clients = new McpClientService(prisma as unknown as PrismaClient);
  const { client, secret } = await clients.create(
    { name: 'Open WebUI', redirectUri: REDIRECT_URI, maxAccess },
    'ada'
  );

  return {
    app,
    host,
    prisma,
    audit,
    clients,
    client: { id: client.id, clientId: client.clientId, secret },
    oauth: app.get(McpOAuthService),
  };
}

type Instance = Awaited<ReturnType<typeof startInstance>>;

type AuthorizeOptions = {
  userId?: string;
  scope?: string;
  clientId?: string;
  redirectUri?: string;
  challengeMethod?: string | null;
  allowed?: string[];
  browser?: CookieBrowser;
};

/** The browser's part: /oauth/auth, the editor (approved directly), back to the client. */
async function authorize(
  instance: Instance,
  {
    userId = 'ada',
    scope = 'mcp:read',
    clientId = instance.client.clientId,
    redirectUri = REDIRECT_URI,
    challengeMethod = 'S256',
    allowed = scope.split(' '),
    browser = new CookieBrowser(),
  }: AuthorizeOptions = {}
) {
  const { verifier, challenge } = pkce();
  const query = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope,
    state: 'state-1',
    resource: `${instance.host}/mcp`,
    ...(challengeMethod && {
      code_challenge: challengeMethod === 'plain' ? verifier : challenge,
      code_challenge_method: challengeMethod,
    }),
  });

  let res = await browser.go(`${instance.host}/oauth/auth?${query}`);

  for (let hop = 0; hop < 8; hop++) {
    const location = res.headers.get('location');

    if (!location) {
      return { status: res.status, body: await res.text() };
    }

    const url = new URL(location, instance.host);

    if (url.href.startsWith(`${EDITOR_URL}/login/mcp/`)) {
      const uid = decodeURIComponent(url.pathname.split('/').pop() ?? '');
      res = await browser.go(
        await instance.oauth.approve(uid, sessionOf(userId), allowed)
      );
      continue;
    }

    if (`${url.origin}${url.pathname}` === redirectUri) {
      return {
        status: res.status,
        code: url.searchParams.get('code') ?? undefined,
        error: url.searchParams.get('error') ?? undefined,
        iss: url.searchParams.get('iss') ?? undefined,
        state: url.searchParams.get('state') ?? undefined,
        verifier,
      };
    }

    res = await browser.go(url.href);
  }

  throw new Error('too many redirects');
}

async function token(instance: Instance, body: Record<string, string>) {
  const res = await fetch(`${instance.host}/oauth/token`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      authorization: basic(instance.client.clientId, instance.client.secret),
    },
    body: new URLSearchParams(body),
  });

  return { status: res.status, body: await res.json() };
}

async function connect(instance: Instance, options: AuthorizeOptions = {}) {
  const { code, verifier } = await authorize(instance, options);
  const { body } = await token(instance, {
    grant_type: 'authorization_code',
    code: code ?? '',
    code_verifier: verifier ?? '',
    redirect_uri: REDIRECT_URI,
    resource: `${instance.host}/mcp`,
  });

  return body as {
    access_token: string;
    refresh_token: string;
    scope: string;
    expires_in: number;
  };
}

async function readRpc(res: Response) {
  const text = await res.text();

  if (res.headers.get('content-type')?.includes('text/event-stream')) {
    const data = text
      .split('\n')
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).trim())
      .pop();

    return JSON.parse(data ?? 'null');
  }

  return text ? JSON.parse(text) : null;
}

let ids = 0;

async function rpc(
  instance: Instance,
  accessToken: string | undefined,
  method: string,
  params: Record<string, unknown> = {}
) {
  const res = await fetch(`${instance.host}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(accessToken && { authorization: `Bearer ${accessToken}` }),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++ids, method, params }),
  });

  return {
    status: res.status,
    challenge: res.headers.get('www-authenticate'),
    body: res.status === 200 ? await readRpc(res) : await res.text(),
  };
}

const callTool = async (
  instance: Instance,
  accessToken: string,
  name: string,
  args: Record<string, unknown>
) => {
  const { body } = await rpc(instance, accessToken, 'tools/call', {
    name,
    arguments: args,
  });

  return body as {
    result?: { content: { text: string }[]; isError?: boolean };
    error?: { message: string };
  };
};

const textOf = (answer: Awaited<ReturnType<typeof callTool>>) =>
  answer.result?.content[0]?.text ?? answer.error?.message ?? '';

const artifacts = (instance: Instance, model: string) =>
  instance.prisma.mcpOAuthArtifact.rows.filter(row => row['model'] === model);

describe('/mcp over HTTP, writing off', () => {
  let instance: Instance;

  beforeAll(async () => {
    instance = await startInstance({ writeEnabled: false });
  }, 30_000);

  afterAll(async () => {
    await instance?.app.close();
    vi.unstubAllEnvs();
  });

  it('answers 401 without a token, pointing at the resource metadata', async () => {
    const { status, challenge } = await rpc(instance, undefined, 'tools/list');

    expect(status).toBe(401);
    expect(challenge).toBe(
      `Bearer resource_metadata="${instance.host}/.well-known/oauth-protected-resource/mcp", scope="mcp:read"`
    );
  });

  it('serves the protected resource metadata at both locations', async () => {
    for (const path of [
      '/.well-known/oauth-protected-resource/mcp',
      '/.well-known/oauth-protected-resource',
    ]) {
      const metadata = await fetch(`${instance.host}${path}`).then(r =>
        r.json()
      );

      expect(metadata).toMatchObject({
        resource: `${instance.host}/mcp`,
        authorization_servers: [`${instance.host}/oauth`],
        scopes_supported: ['mcp:read'],
      });
    }
  });

  it('serves the authorization server metadata with only what /mcp needs', async () => {
    const metadata = await fetch(
      `${instance.host}/.well-known/oauth-authorization-server/oauth`
    ).then(r => r.json());

    expect(metadata).toMatchObject({
      issuer: `${instance.host}/oauth`,
      authorization_endpoint: `${instance.host}/oauth/auth`,
      token_endpoint: `${instance.host}/oauth/token`,
      revocation_endpoint: `${instance.host}/oauth/token/revocation`,
      code_challenge_methods_supported: ['S256'],
      response_types_supported: ['code'],
      token_endpoint_auth_methods_supported: ['client_secret_basic'],
      scopes_supported: ['mcp:read'],
    });
    expect(metadata.grant_types_supported.sort()).toEqual([
      'authorization_code',
      'refresh_token',
    ]);
    expect(metadata.registration_endpoint).toBeUndefined();
    expect(metadata.introspection_endpoint).toBeUndefined();
    expect(metadata.userinfo_endpoint).toBeUndefined();
  });

  it('runs the whole flow and lists only the read tools', async () => {
    const tokens = await connect(instance, { scope: 'mcp:read mcp:write' });

    // the flag is off: mcp:write is not granted even when asked for
    expect(tokens.scope).toBe('mcp:read');
    expect(tokens.expires_in).toBe(3600);

    const { status, body } = await rpc(
      instance,
      tokens.access_token,
      'tools/list'
    );

    expect(status).toBe(200);
    expect(
      body.result.tools.map((tool: { name: string }) => tool.name).sort()
    ).toEqual(['get_schema', 'graphql_query']);
    expect(
      body.result.tools.every(
        (tool: { annotations: { readOnlyHint: boolean } }) =>
          tool.annotations.readOnlyHint
      )
    ).toBe(true);
  });

  it('stores codes and tokens only hashed', async () => {
    const tokens = await connect(instance);
    const stored = JSON.stringify(instance.prisma.mcpOAuthArtifact.rows);

    expect(stored).not.toContain(tokens.access_token);
    expect(stored).not.toContain(tokens.refresh_token);
    expect(stored).not.toContain(instance.client.secret);
  });

  it('runs a query as the user who connected', async () => {
    const tokens = await connect(instance);

    expect(
      JSON.parse(
        textOf(
          await callTool(instance, tokens.access_token, 'graphql_query', {
            query: '{ me }',
          })
        )
      )
    ).toEqual({ data: { me: 'ada@example.com' } });
  });

  it('answers with the rights of the user: one may list users, the other not', async () => {
    const ada = await connect(instance, { userId: 'ada' });
    const bob = await connect(instance, { userId: 'bob' });
    const query = { query: '{ users { id email } }' };

    expect(
      JSON.parse(
        textOf(
          await callTool(instance, ada.access_token, 'graphql_query', query)
        )
      )
    ).toEqual({
      data: { users: [{ id: 'u1', email: 'someone@example.com' }] },
    });
    expect(
      JSON.parse(
        textOf(
          await callTool(instance, bob.access_token, 'graphql_query', query)
        )
      )
    ).toMatchObject({ errors: [{ message: 'Forbidden' }] });
  });

  it('reads the rights fresh on every request', async () => {
    const bob = await connect(instance, { userId: 'bob' });
    const query = { query: '{ users { id } }' };
    const bobUser = instance.prisma.user.rows.find(row => row['id'] === 'bob');

    (bobUser as { roleIDs: string[] }).roleIDs = ['editor'];

    try {
      expect(
        JSON.parse(
          textOf(
            await callTool(instance, bob.access_token, 'graphql_query', query)
          )
        )
      ).toEqual({ data: { users: [{ id: 'u1' }] } });
    } finally {
      (bobUser as { roleIDs: string[] }).roleIDs = ['login-only'];
    }
  });

  it('does not let a user without CanLoginEditor connect', async () => {
    await expect(authorize(instance, { userId: 'eve' })).rejects.toThrow(
      'Only users who may sign in to the editor can connect.'
    );
  });

  it('refuses graphql_mutate, which does not exist with writing off', async () => {
    const tokens = await connect(instance);
    const answer = await callTool(
      instance,
      tokens.access_token,
      'graphql_mutate',
      {
        query: 'mutation { renameMe(name: "x") }',
      }
    );

    expect(answer.result?.isError ?? Boolean(answer.error)).toBe(true);
    expect(textOf(answer)).toMatch(/graphql_mutate/);
  });

  it('refuses a mutation sent to graphql_query', async () => {
    const tokens = await connect(instance);
    const answer = await callTool(
      instance,
      tokens.access_token,
      'graphql_query',
      {
        query: 'mutation { renameMe(name: "x") }',
      }
    );

    expect(answer.result?.isError).toBe(true);
    expect(textOf(answer)).toMatch(/only runs a query/);
  });

  it('refuses a mutation hidden in a document with several operations', async () => {
    const tokens = await connect(instance);
    const answer = await callTool(
      instance,
      tokens.access_token,
      'graphql_query',
      {
        query: 'query A { me } mutation B { renameMe(name: "x") }',
      }
    );

    expect(answer.result?.isError).toBe(true);
    expect(textOf(answer)).toMatch(/exactly one operation/);
  });

  it('keeps denied fields out of get_schema and refuses them in queries', async () => {
    const tokens = await connect(instance);
    const peer = textOf(
      await callTool(instance, tokens.access_token, 'get_schema', {
        types: ['Peer'],
      })
    );
    const overview = textOf(
      await callTool(instance, tokens.access_token, 'get_schema', {})
    );
    const query = await callTool(
      instance,
      tokens.access_token,
      'graphql_query',
      {
        query: '{ peers { id token } }',
      }
    );

    expect(peer).toContain('type Peer');
    expect(peer).not.toContain('token');
    expect(overview).not.toMatch(/createApiToken|renameMe/);
    expect(query.result?.isError).toBe(true);
    expect(textOf(query)).toMatch(/Cannot query field "token"/);
    expect(textOf(query)).not.toContain('peer-secret');
  });

  it('refuses an authorization request without PKCE or with plain', async () => {
    for (const challengeMethod of [null, 'plain']) {
      const result = await authorize(instance, { challengeMethod });

      expect(result.code).toBeUndefined();
      expect(result.error).toBe('invalid_request');
    }
  });

  it('refuses a redirect URI that is not exactly the registered one', async () => {
    for (const redirectUri of [
      `${REDIRECT_URI}/`,
      `${REDIRECT_URI}?x=1`,
      'https://attacker.example/callback',
    ]) {
      const result = await authorize(instance, { redirectUri });

      expect(result.code).toBeUndefined();
      expect(result.status).toBe(400);
    }
  });

  it('refuses a token exchange with the wrong verifier or secret', async () => {
    const { code } = await authorize(instance);
    const wrongVerifier = await token(instance, {
      grant_type: 'authorization_code',
      code: code ?? '',
      code_verifier: pkce().verifier,
      redirect_uri: REDIRECT_URI,
    });

    expect(wrongVerifier.body.error).toBe('invalid_grant');

    const second = await authorize(instance);
    const res = await fetch(`${instance.host}/oauth/token`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        authorization: basic(instance.client.clientId, 'wrong-secret'),
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: second.code ?? '',
        code_verifier: second.verifier ?? '',
        redirect_uri: REDIRECT_URI,
      }),
    });

    expect(res.status).toBe(401);
  });

  it('refuses an expired access token', async () => {
    const tokens = await connect(instance);
    const row = instance.prisma.mcpOAuthArtifact.rows.find(
      candidate =>
        candidate['model'] === 'AccessToken' &&
        candidate['idHash'] === sha256(tokens.access_token)
    ) as { payload: { exp: number } };

    row.payload.exp = Math.floor(Date.now() / 1000) - 1;

    expect(
      (await rpc(instance, tokens.access_token, 'tools/list')).status
    ).toBe(401);
  });

  it('refuses a revoked access token', async () => {
    const tokens = await connect(instance);
    const res = await fetch(`${instance.host}/oauth/token/revocation`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        authorization: basic(instance.client.clientId, instance.client.secret),
      },
      body: new URLSearchParams({ token: tokens.access_token }),
    });

    expect(res.status).toBe(200);
    expect(
      (await rpc(instance, tokens.access_token, 'tools/list')).status
    ).toBe(401);
  });

  it('does not let a client revoke the token of another client', async () => {
    const tokens = await connect(instance);
    const other = await instance.clients.create(
      {
        name: 'Other',
        redirectUri: REDIRECT_URI,
        maxAccess: McpAccess.dangerous,
      },
      'ada'
    );
    const res = await fetch(`${instance.host}/oauth/token/revocation`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        authorization: basic(other.client.clientId, other.secret),
      },
      body: new URLSearchParams({ token: tokens.access_token }),
    });

    expect(res.status).toBe(400);
    expect(
      (await rpc(instance, tokens.access_token, 'tools/list')).status
    ).toBe(200);
  });

  it('refuses every token of a grant whose refresh token was revoked', async () => {
    const tokens = await connect(instance);

    await fetch(`${instance.host}/oauth/token/revocation`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        authorization: basic(instance.client.clientId, instance.client.secret),
      },
      body: new URLSearchParams({ token: tokens.refresh_token }),
    });

    expect(
      (await rpc(instance, tokens.access_token, 'tools/list')).status
    ).toBe(401);
  });

  it('refuses a token for another audience', async () => {
    const tokens = await connect(instance);
    const real = await instance.oauth.provider.AccessToken.find(
      tokens.access_token
    );
    const client = await instance.oauth.provider.Client.find(
      instance.client.clientId
    );
    assert.ok(real && client);
    const foreign = await new instance.oauth.provider.AccessToken({
      client,
      accountId: real.accountId,
      grantId: real.grantId,
      gty: 'authorization_code',
      scope: 'mcp:read',
      aud: 'https://other.example/mcp',
    }).save();

    expect((await rpc(instance, foreign, 'tools/list')).status).toBe(401);
  });

  it('refuses a token of another instance', async () => {
    const other = await startInstance({ writeEnabled: false });

    try {
      const tokens = await connect(other);

      expect((await rpc(other, tokens.access_token, 'tools/list')).status).toBe(
        200
      );
      expect(
        (await rpc(instance, tokens.access_token, 'tools/list')).status
      ).toBe(401);
    } finally {
      await other.app.close();
      vi.stubEnv('HOST_URL', instance.host);
    }
  }, 30_000);

  it('rotates the refresh token and takes the grant away when an old one comes back', async () => {
    const tokens = await connect(instance);
    const refresh = (refreshToken: string) =>
      token(instance, {
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      });

    const first = await refresh(tokens.refresh_token);
    expect(first.status).toBe(200);
    expect(first.body.refresh_token).not.toBe(tokens.refresh_token);

    const reused = await refresh(tokens.refresh_token);
    expect(reused.body.error).toBe('invalid_grant');

    // reuse revokes the whole grant, the newest tokens included
    expect((await refresh(first.body.refresh_token)).body.error).toBe(
      'invalid_grant'
    );
    expect(
      (await rpc(instance, first.body.access_token, 'tools/list')).status
    ).toBe(401);
  });

  it.each([
    [
      'is deactivated',
      (user: Record<string, unknown>) => (user['active'] = false),
    ],
    [
      'changes the password',
      (user: Record<string, unknown>) => (user['password'] = '$argon2id$new'),
    ],
    [
      'gets the 2FA reset',
      (user: Record<string, unknown>) => (user['totpSecret'] = 'new-totp'),
    ],
  ])('ends every connection of a user who %s', async (_, change) => {
    const tokens = await connect(instance, { userId: 'bob' });
    const bob = instance.prisma.user.rows.find(row => row['id'] === 'bob');
    assert.ok(bob);
    const before = { ...bob };

    change(bob);

    try {
      expect(
        (await rpc(instance, tokens.access_token, 'tools/list')).status
      ).toBe(401);
      expect(
        (
          await token(instance, {
            grant_type: 'refresh_token',
            refresh_token: tokens.refresh_token,
          })
        ).body.error
      ).toBe('invalid_grant');
    } finally {
      Object.assign(bob, before);
    }
  });

  it('ends every connection of a client an admin revoked', async () => {
    const { client, secret } = await instance.clients.create(
      {
        name: 'Short-lived',
        redirectUri: REDIRECT_URI,
        maxAccess: McpAccess.dangerous,
      },
      'ada'
    );
    const saved = instance.client;
    instance.client = { id: client.id, clientId: client.clientId, secret };

    try {
      const tokens = await connect(instance);
      expect(
        (await rpc(instance, tokens.access_token, 'tools/list')).status
      ).toBe(200);

      await instance.clients.revoke(client.id);

      expect(
        (await rpc(instance, tokens.access_token, 'tools/list')).status
      ).toBe(401);
      expect(
        artifacts(instance, 'AccessToken').some(
          row => row['clientId'] === client.clientId
        )
      ).toBe(false);
    } finally {
      instance.client = saved;
    }
  });

  it('answers a refresh that lost the race for its token with invalid_grant', async () => {
    const { refresh_token } = await connect(instance);
    const consume = vi
      .spyOn(instance.prisma.mcpOAuthArtifact, 'updateMany')
      .mockResolvedValueOnce({ count: 0 });

    try {
      const { status, body } = await token(instance, {
        grant_type: 'refresh_token',
        refresh_token,
      });

      expect(consume).toHaveBeenCalledOnce();
      expect(status).toBe(400);
      expect(body.error).toBe('invalid_grant');
    } finally {
      consume.mockRestore();
    }
  });

  it('counts /oauth requests by the address the proxy saw, not by what the caller claims', async () => {
    const limited = await startInstance({ writeEnabled: false, rateLimit: 3 });

    try {
      const statuses = [];

      for (let i = 0; i < 4; i++) {
        const res = await fetch(
          `${limited.host}/oauth/.well-known/openid-configuration`,
          {
            headers: {
              'cf-connecting-ip': `203.0.113.${i}`,
              'x-forwarded-for': `203.0.113.${i}, 198.51.100.7`,
            },
          }
        );
        statuses.push(res.status);
      }

      expect(statuses).toEqual([200, 200, 200, 429]);
    } finally {
      await limited.app.close();
      vi.stubEnv('HOST_URL', instance.host);
    }
  }, 30_000);

  it('gives the token endpoints a limit of their own, since one client refreshes for all its users', async () => {
    const limited = await startInstance({
      writeEnabled: false,
      rateLimit: 2,
      tokenRateLimit: 5,
    });

    try {
      const statuses = [];

      for (const path of [
        '/oauth/token',
        '/oauth/token/revocation',
        '/oauth/token?x=1',
        '/oauth/token',
        '/oauth/token',
        '/oauth/token',
      ]) {
        const res = await fetch(`${limited.host}${path}`, { method: 'POST' });
        statuses.push(res.status === 429);
      }

      expect(statuses).toEqual([false, false, false, false, false, true]);

      const metadata = await fetch(
        `${limited.host}/oauth/.well-known/openid-configuration`
      );
      expect(metadata.status).toBe(200);
    } finally {
      await limited.app.close();
      vi.stubEnv('HOST_URL', instance.host);
    }
  }, 30_000);

  it('stops looking up bad tokens from an address that keeps sending them', async () => {
    const limited = await startInstance({ writeEnabled: false, rateLimit: 3 });

    try {
      const lookups = vi.spyOn(limited.oauth, 'verifyAccessToken');
      const statuses = [];

      for (let i = 0; i < 5; i++) {
        statuses.push((await rpc(limited, `bad-${i}`, 'tools/list')).status);
      }

      expect(statuses).toEqual([401, 401, 401, 429, 429]);
      expect(lookups).toHaveBeenCalledTimes(3);
      expect((await rpc(limited, undefined, 'tools/list')).status).toBe(401);
    } finally {
      await limited.app.close();
      vi.stubEnv('HOST_URL', instance.host);
    }
  }, 30_000);

  it('limits requests per minute on /oauth and on /mcp', async () => {
    const limited = await startInstance({ writeEnabled: false, rateLimit: 8 });

    try {
      const tokens = await connect(limited);
      const mcp = [];
      const metadata = [];

      for (let i = 0; i < 9; i++) {
        mcp.push(
          (await rpc(limited, tokens.access_token, 'tools/list')).status
        );
        metadata.push(
          (
            await fetch(
              `${limited.host}/oauth/.well-known/openid-configuration`
            )
          ).status
        );
      }

      expect(mcp.slice(0, 8).every(status => status === 200)).toBe(true);
      expect(mcp[8]).toBe(429);
      expect(metadata).toContain(429);
    } finally {
      await limited.app.close();
      vi.stubEnv('HOST_URL', instance.host);
    }
  }, 30_000);

  it('refuses a request from a foreign browser origin', async () => {
    const tokens = await connect(instance);
    const res = await fetch(`${instance.host}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${tokens.access_token}`,
        origin: 'https://attacker.example',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
        params: {},
      }),
    });

    expect(res.status).toBe(403);
  });
});

describe('/mcp over HTTP, writing on', () => {
  let instance: Instance;

  beforeAll(async () => {
    instance = await startInstance({ writeEnabled: true });
  }, 30_000);

  afterAll(async () => {
    await instance?.app.close();
    vi.unstubAllEnvs();
  });

  it('advertises mcp:write and lists the mutation tool as destructive', async () => {
    const metadata = await fetch(
      `${instance.host}/.well-known/oauth-authorization-server/oauth`
    ).then(r => r.json());
    const tokens = await connect(instance, { scope: 'mcp:read mcp:write' });
    const { body } = await rpc(instance, tokens.access_token, 'tools/list');
    const mutate = body.result.tools.find(
      (tool: { name: string }) => tool.name === 'graphql_mutate'
    );

    expect(metadata.scopes_supported).toEqual([
      'mcp:read',
      'mcp:write',
      'mcp:dangerous',
    ]);
    expect(tokens.scope).toBe('mcp:read mcp:write');
    expect(mutate.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
    });
  });

  it('names every scope in the 401, since Claude asks for nothing else', async () => {
    const { status, challenge } = await rpc(instance, undefined, 'tools/list');

    expect(status).toBe(401);
    expect(challenge).toContain('scope="mcp:read mcp:write mcp:dangerous"');
  });

  it('refuses a mutation without mcp:write', async () => {
    const tokens = await connect(instance, { scope: 'mcp:read' });
    const answer = await callTool(
      instance,
      tokens.access_token,
      'graphql_mutate',
      {
        query: 'mutation { renameMe(name: "x") }',
      }
    );

    expect(tokens.scope).toBe('mcp:read');
    expect(answer.result?.isError).toBe(true);
    expect(textOf(answer)).toMatch(/mcp:write/);
  });

  it('connects read only when the user allows no more, also after a refresh', async () => {
    const tokens = await connect(instance, {
      scope: 'mcp:read mcp:write',
      allowed: ['mcp:read'],
    });
    const refreshed = await token(instance, {
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
    });

    expect(tokens.scope).toBe('mcp:read');
    expect(refreshed.body.scope).toBe('mcp:read');

    for (const accessToken of [
      tokens.access_token,
      refreshed.body.access_token,
    ]) {
      const read = await callTool(instance, accessToken, 'graphql_query', {
        query: '{ users { id } }',
      });
      const write = await callTool(instance, accessToken, 'graphql_mutate', {
        query: 'mutation { renameMe(name: "x") }',
      });

      expect(read.result?.isError).toBeFalsy();
      expect(write.result?.isError).toBe(true);
      expect(textOf(write)).toMatch(/mcp:write/);
    }
  });

  it.each([
    [['mcp:read', 'mcp:write'], /Cannot query field "createApiToken"/],
    [['mcp:read', 'mcp:write', 'mcp:dangerous'], /api-secret/],
  ])(
    'lifts the denylist only for a connection allowed dangerous writing: %j',
    async (allowed, expected) => {
      const tokens = await connect(instance, {
        scope: 'mcp:read mcp:write mcp:dangerous',
        allowed,
      });
      const answer = await callTool(
        instance,
        tokens.access_token,
        'graphql_mutate',
        { query: 'mutation { createApiToken(name: "x") }' }
      );

      expect(tokens.scope).toBe(allowed.join(' '));
      expect(textOf(answer)).toMatch(expected);
    }
  );

  it('never grants more than the client asked for', async () => {
    const tokens = await connect(instance, {
      scope: 'mcp:read',
      allowed: ['mcp:read', 'mcp:write', 'mcp:dangerous'],
    });

    expect(tokens.scope).toBe('mcp:read');
  });

  it.each([[[]], [['mcp:admin']]])(
    'refuses an approval without any of the rights asked for: %j',
    async allowed => {
      await expect(
        authorize(instance, { scope: 'mcp:read mcp:write', allowed })
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  );

  it('asks again when the same browser reconnects, so the choice can change', async () => {
    const browser = new CookieBrowser();
    const scope = 'mcp:read mcp:write';
    const first = await connect(instance, {
      browser,
      scope,
      allowed: ['mcp:read'],
    });
    const second = await connect(instance, { browser, scope });

    expect(first.scope).toBe('mcp:read');
    expect(second.scope).toBe('mcp:read mcp:write');
  });

  it('runs a mutation with mcp:write and records it in the audit log without its payload', async () => {
    const tokens = await connect(instance, { scope: 'mcp:read mcp:write' });
    const answer = await callTool(
      instance,
      tokens.access_token,
      'graphql_mutate',
      {
        query: 'mutation Rename($name: String!) { renameMe(name: $name) }',
        variables: { name: 'payload-value' },
      }
    );

    expect(JSON.parse(textOf(answer))).toEqual({
      data: { renameMe: 'payload-value' },
    });
    await vi.waitFor(() => expect(instance.audit.record).toHaveBeenCalled());
    expect(instance.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        mutation: 'mcp:Rename',
        userId: 'ada',
        success: true,
        sessionId: expect.stringMatching(/^mcp:/),
        tokenName: 'Open WebUI',
      })
    );
    expect(JSON.stringify(instance.audit.record.mock.calls)).not.toContain(
      'payload-value'
    );
  });

  it('shows and grants no more than the admin allowed the client', async () => {
    const limited = await startInstance({
      writeEnabled: true,
      maxAccess: McpAccess.write,
    });

    try {
      const everything = 'mcp:read mcp:write mcp:dangerous';
      const shown = vi.spyOn(limited.oauth, 'authorizationRequest');
      const tokens = await connect(limited, { scope: everything });

      await expect(shown.mock.results[0].value).resolves.toMatchObject({
        scopes: ['mcp:read', 'mcp:write'],
      });
      expect(tokens.scope).toBe('mcp:read mcp:write');
    } finally {
      await limited.app.close();
    }
  });

  it('refuses a denied mutation', async () => {
    const tokens = await connect(instance, { scope: 'mcp:read mcp:write' });
    const answer = await callTool(
      instance,
      tokens.access_token,
      'graphql_mutate',
      {
        query: 'mutation { createApiToken(name: "x") }',
      }
    );

    expect(answer.result?.isError).toBe(true);
    expect(textOf(answer)).toMatch(/Cannot query field "createApiToken"/);
  });
});
