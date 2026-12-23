import {
  BadRequestException,
  ForbiddenException,
  Global,
  type INestApplication,
  Logger,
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
import {
  DistributedCounters,
  DragonflyConnection,
  MemoryDragonflyConnection,
} from '@wepublish/dragonfly/api';
import { PrismaModule } from '@wepublish/nest-modules';
import {
  MCP_CLIENT_PAUSED,
  MCP_SIGN_IN_AGAIN,
  MCP_TWO_FACTOR_MISSING,
  SIGNED_IN_AS_SOMEONE_ELSE,
} from '@wepublish/permissions';
import {
  buildSchema,
  GraphQLError,
  GraphQLObjectType,
  GraphQLSchema,
} from 'graphql';
import { readFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { join } from 'node:path';
import { McpClientService } from './clients/mcp-client.service';
import { GraphqlExecutor } from './graphql/graphql-executor';
import { BUSY, LoadRefused } from './load/limits';
import { McpLoadModule } from './load/mcp-load.module';
import { McpLoadService } from './load/mcp-load.service';
import { ToolGate } from './load/tool-gate';
import { McpModule } from './mcp.module';
import { EditorHandoffLoginProvider } from './oauth/editor-handoff.login-provider';
import { McpOAuthService } from './oauth/mcp-oauth.service';
import { sha256 } from './oauth/oauth-adapter';
import { memoryPrisma, MemoryPrisma } from './testing/memory-prisma';
import { basic, CookieBrowser, pkce } from './testing/oauth-test-client';

const EDITOR_URL = 'https://editor.example';
const REDIRECT_URI = 'https://client.example/callback';

const schema = buildSchema(`
  type Query {
    me: String
    users: [SensitiveDataUser!]!
    peers: [Peer!]!
  }
  type Mutation {
    renameMe(name: String!): String
    createApiToken(name: String!): String
    updateUserRole(id: String!): String
    touchUser: SensitiveDataUser
  }
  type SensitiveDataUser { id: ID! email: String }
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
fieldsOf(schema.getMutationType())['updateUserRole'].resolve = (_, { id }) =>
  id;

const touchUser = vi.fn(() => ({ id: 'u1', email: 'someone@example.com' }));
fieldsOf(schema.getMutationType())['touchUser'].resolve = touchUser;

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
  await prisma.userRole.create({
    data: {
      id: 'writer',
      permissionIDs: [
        'CAN_LOGIN_EDITOR',
        'CAN_PREVIEW',
        'CAN_GET_ARTICLE',
        'CAN_CREATE_ARTICLE',
        'CAN_PUBLISH_ARTICLE',
      ],
    },
  });

  for (const [id, roleIDs] of [
    ['ada', ['editor']],
    ['bob', ['login-only']],
    ['eve', []],
    ['cleo', ['writer']],
  ] as const) {
    await prisma.user.create({
      data: {
        id,
        email: `${id}@example.com`,
        active: true,
        roleIDs,
        password: `$argon2id$v=19$${id}`,
        totpSecret: null,
        totpExempt: true,
      },
    });
  }

  for (const [id, totp] of [
    ['dan', {}],
    ['flo', { totpEnabled: true, totpSecret: 'flo-secret' }],
    ['gus', { wepublishLoginSubject: 'wepublish-gus' }],
  ] as const) {
    await prisma.user.create({
      data: {
        id,
        email: `${id}@example.com`,
        active: true,
        roleIDs: ['editor'],
        password: `$argon2id$v=19$${id}`,
        ...totp,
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
    createdAt: new Date(),
    origin: 'password',
  }) as unknown as AuthSession;

async function startInstance({
  writeEnabled,
  rateLimit = 10_000,
  tokenRateLimit = rateLimit,
  maxAccess = McpAccess.dangerous,
  enforcePrivacyMode = false,
  graphqlSchema = schema,
  hostURL,
  totalRateLimit = 10_000,
  clientRateLimit = totalRateLimit,
}: {
  writeEnabled: boolean;
  rateLimit?: number;
  tokenRateLimit?: number;
  maxAccess?: McpAccess;
  enforcePrivacyMode?: boolean;
  graphqlSchema?: GraphQLSchema;
  hostURL?: string;
  totalRateLimit?: number;
  clientRateLimit?: number;
}) {
  const port = await freePort();
  const host = `http://127.0.0.1:${port}`;

  vi.stubEnv('HOST_URL', hostURL ?? host);
  vi.stubEnv('EDITOR_URL', EDITOR_URL);
  vi.stubEnv('APP_SECRET_KEY', 'a-test-secret-of-sufficient-length');
  vi.stubEnv('MCP_WRITE_ENABLED', String(writeEnabled));
  vi.stubEnv('MCP_RATE_LIMIT_PER_MINUTE', String(rateLimit));
  vi.stubEnv('MCP_OAUTH_RATE_LIMIT_PER_MINUTE', String(rateLimit));
  vi.stubEnv('MCP_OAUTH_TOKEN_RATE_LIMIT_PER_MINUTE', String(tokenRateLimit));
  vi.stubEnv('MCP_TOTAL_RATE_LIMIT_PER_MINUTE', String(totalRateLimit));
  vi.stubEnv('MCP_CLIENT_RATE_LIMIT_PER_MINUTE', String(clientRateLimit));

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
      { provide: GraphQLSchemaHost, useValue: { schema: graphqlSchema } },
      {
        provide: DistributedCounters,
        useValue: { increment: async () => ({ status: 'not-configured' }) },
      },
      {
        provide: DragonflyConnection,
        useValue: new MemoryDragonflyConnection(),
      },
    ],
    exports: [GraphQLSchemaHost, DistributedCounters, DragonflyConnection],
  })
  class FakeInfrastructureModule {}

  const module = await Test.createTestingModule({
    imports: [FakeInfrastructureModule, McpLoadModule, McpModule],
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
    {
      name: 'Open WebUI',
      redirectUri: REDIRECT_URI,
      maxAccess,
      enforcePrivacyMode,
    },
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
  prompt?: string;
  clientId?: string;
  redirectUri?: string;
  challengeMethod?: string | null;
  allowed?: string[];
  privacyMode?: boolean;
  browser?: CookieBrowser;
};

/** The browser's part: /oauth/auth, the editor (approved directly), back to the client. */
async function authorize(
  instance: Instance,
  {
    userId = 'ada',
    scope = 'mcp:read',
    prompt,
    clientId = instance.client.clientId,
    redirectUri = REDIRECT_URI,
    challengeMethod = 'S256',
    allowed = scope.split(' '),
    privacyMode = false,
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
    ...(prompt && { prompt }),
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
        await instance.oauth.approve(
          uid,
          sessionOf(userId),
          allowed,
          privacyMode
        )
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

async function startSignIn(instance: Instance, browser: CookieBrowser) {
  const started = await browser.go(
    `${instance.host}/oauth/auth?${new URLSearchParams({
      client_id: instance.client.clientId,
      response_type: 'code',
      redirect_uri: REDIRECT_URI,
      scope: 'mcp:read',
      code_challenge: pkce().challenge,
      code_challenge_method: 'S256',
    })}`
  );
  const interaction = new URL(
    started.headers.get('location') ?? '',
    instance.host
  ).href;

  return {
    interaction,
    uid: interaction.split('/').pop() ?? '',
    cookies: started.headers.getSetCookie(),
  };
}

async function token(
  instance: Instance,
  body: Record<string, string>,
  { clientId, secret } = {
    clientId: instance.client.clientId,
    secret: instance.client.secret,
  }
) {
  const res = await fetch(`${instance.host}/oauth/token`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      authorization: basic(clientId, secret),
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

const deferred = () => {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>(done => (resolve = done));

  return { promise, resolve };
};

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
    result?: {
      content: { text: string }[];
      isError?: boolean;
      structuredContent?: Record<string, unknown>;
    };
    error?: { message: string };
  };
};

const ping = async (instance: Instance, accessToken: string) => {
  const res = await fetch(`${instance.host}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: ++ids,
      method: 'tools/list',
      params: {},
    }),
  });
  await res.text();

  return { status: res.status, retryAfter: res.headers.get('retry-after') };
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
      token_endpoint_auth_methods_supported: [
        'client_secret_basic',
        'client_secret_post',
      ],
      scopes_supported: ['mcp:read'],
      authorization_response_iss_parameter_supported: true,
    });
    expect(metadata.grant_types_supported.sort()).toEqual([
      'authorization_code',
      'refresh_token',
    ]);
    expect(metadata.registration_endpoint).toBeUndefined();
    expect(metadata.introspection_endpoint).toBeUndefined();
    expect(metadata.userinfo_endpoint).toBeUndefined();
    expect(metadata.dpop_signing_alg_values_supported).toBeUndefined();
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
    ).toEqual([
      'comments',
      'design',
      'fetch',
      'get_schema',
      'graphql_query',
      'search',
      'statistics',
    ]);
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

  it('logs who used which tool and how it went, never what was asked or answered', async () => {
    const tokens = await connect(instance);
    const log = vi.spyOn(Logger.prototype, 'log').mockReturnValue(undefined);

    try {
      await callTool(instance, tokens.access_token, 'graphql_query', {
        query: '{ me }',
      });
      await callTool(instance, tokens.access_token, 'graphql_query', {
        query: '{ secretQuestion }',
      });

      const lines = log.mock.calls
        .map(([line]) => String(line))
        .filter(line => line.startsWith('graphql_query'));

      expect(lines).toEqual([
        expect.stringMatching(
          /^graphql_query ok client=mcp_\S+ user=ada ms=\d+ bytes=\d+$/
        ),
        expect.stringMatching(/^graphql_query refused client=mcp_\S+ user=ada/),
      ]);
      expect(lines.join()).not.toMatch(/secretQuestion|ada@example\.com/);
    } finally {
      log.mockRestore();
    }
  });

  it('logs only what kind of error was unexpected, since its message may quote what was asked', async () => {
    const tokens = await connect(instance);
    const error = vi
      .spyOn(Logger.prototype, 'error')
      .mockReturnValue(undefined);
    const broken = vi
      .spyOn(GraphqlExecutor.prototype, 'describe')
      .mockImplementation(() => {
        throw new TypeError('ada@example.com is not iterable');
      });

    try {
      const answer = await callTool(
        instance,
        tokens.access_token,
        'get_schema',
        {}
      );

      expect(answer.result?.isError).toBe(true);
      expect(textOf(answer)).not.toContain('ada@example.com');
      expect(error.mock.calls).toEqual([['get_schema failed: TypeError']]);
    } finally {
      broken.mockRestore();
      error.mockRestore();
    }
  });

  it('tells the assistant that this connection may only read', async () => {
    const tokens = await connect(instance);
    const { body } = await rpc(instance, tokens.access_token, 'initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    });

    expect(body.result.instructions).toContain('This connection may only read');
    expect(body.result.instructions).not.toContain('graphql_mutate');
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
    ).toMatchObject({
      errors: [{ message: expect.stringMatching(/^Forbidden: .*permission/) }],
    });
  });

  describe('with the privacy mode of the client', () => {
    const row = () => instance.prisma.mcpClient.rows[0];
    const readEmails = (tokens: { access_token: string }) =>
      callTool(instance, tokens.access_token, 'graphql_query', {
        query: '{ users { id email } }',
      });
    const introduce = async (tokens: { access_token: string }) =>
      (
        await rpc(instance, tokens.access_token, 'initialize', {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'test', version: '1' },
        })
      ).body.result.instructions as string;

    afterEach(() => {
      row()['enforcePrivacyMode'] = false;
    });

    it('keeps personal data back from someone who may see it in the editor, at once on a running connection', async () => {
      const ada = await connect(instance, { userId: 'ada' });
      expect((await readEmails(ada)).result?.isError).toBeFalsy();

      row()['enforcePrivacyMode'] = true;
      const refused = await readEmails(ada);
      const described = textOf(
        await callTool(instance, ada.access_token, 'get_schema', {
          types: ['SensitiveDataUser'],
        })
      );

      expect(refused.result?.isError).toBe(true);
      expect(textOf(refused)).toMatch(/Cannot query field "email"/);
      expect(textOf(refused)).not.toContain('someone@example.com');
      expect(described).toContain('type SensitiveDataUser');
      expect(described).not.toMatch(/^\s+email:/m);
      expect(described).toMatch(
        /# Left out here: [^\n]*\bemail\b[^\n]*privacy mode is on/
      );
      expect(
        textOf(
          await callTool(instance, ada.access_token, 'graphql_query', {
            query: '{ users { id } }',
          })
        )
      ).toBe('{"data":{"users":[{"id":"u1"}]}}');
    });

    it('stays on for a person who leaves it on, also after a refresh', async () => {
      const ada = await connect(instance, { userId: 'ada', privacyMode: true });
      const refreshed = await token(instance, {
        grant_type: 'refresh_token',
        refresh_token: ada.refresh_token,
      });

      expect(textOf(await readEmails(refreshed.body))).toMatch(
        /Cannot query field "email"/
      );
      expect(await introduce(refreshed.body)).toContain('Privacy mode is on');

      const again = await connect(instance, { userId: 'ada' });
      expect((await readEmails(again)).result?.isError).toBeFalsy();
    });

    it('does not let a person switch it off while an admin enforces it, nor counts that choice later', async () => {
      row()['enforcePrivacyMode'] = true;
      const ada = await connect(instance, {
        userId: 'ada',
        privacyMode: false,
      });

      expect((await readEmails(ada)).result?.isError).toBe(true);

      row()['enforcePrivacyMode'] = false;
      expect((await readEmails(ada)).result?.isError).toBe(true);
    });

    it('keeps a connection private that was allowed just before an admin enforced it', async () => {
      const approve = instance.oauth.approve.bind(instance.oauth);
      const enforcing = vi
        .spyOn(instance.oauth, 'approve')
        .mockImplementation(async (...args) => {
          const url = await approve(...args);
          row()['enforcePrivacyMode'] = true;

          return url;
        });

      try {
        const ada = await connect(instance, { userId: 'ada' });
        row()['enforcePrivacyMode'] = false;

        expect((await readEmails(ada)).result?.isError).toBe(true);
      } finally {
        enforcing.mockRestore();
      }
    });

    it('is on for a connection from before there was a choice', async () => {
      const ada = await connect(instance, { userId: 'ada' });

      for (const artifact of instance.prisma.mcpOAuthArtifact.rows) {
        artifact['privacyMode'] = null;
      }

      expect((await readEmails(ada)).result?.isError).toBe(true);
    });

    it('is on for someone who was not asked', async () => {
      const approve = instance.oauth.approve.bind(instance.oauth);
      const unasked = vi
        .spyOn(instance.oauth, 'approve')
        .mockImplementation((uid, session, scopes) =>
          approve(uid, session, scopes)
        );

      try {
        const ada = await connect(instance, { userId: 'ada' });

        expect(textOf(await readEmails(ada))).toMatch(
          /Cannot query field "email"/
        );
      } finally {
        unasked.mockRestore();
      }
    });

    it('is on when nothing says that it is off', async () => {
      const ada = await connect(instance, { userId: 'ada' });
      row()['enforcePrivacyMode'] = undefined;

      expect((await readEmails(ada)).result?.isError).toBe(true);
    });

    it('tells the assistant, so it explains instead of searching', async () => {
      const ada = await connect(instance, { userId: 'ada' });
      const open = await introduce(ada);
      row()['enforcePrivacyMode'] = true;
      const closed = await introduce(ada);

      expect(open).toContain('filter: { text: "..." }');
      expect(open).not.toContain('Privacy mode');
      expect(closed).toContain('Privacy mode is on');
      expect(closed).not.toContain('filter: { text: "..." }');
    });

    it.each([true, false])(
      'shows on the consent page whether an admin enforces it: %s',
      async enforcePrivacyMode => {
        row()['enforcePrivacyMode'] = enforcePrivacyMode;
        const shown = vi.spyOn(instance.oauth, 'authorizationRequest');

        try {
          await connect(instance);
          await expect(shown.mock.results[0].value).resolves.toMatchObject({
            enforcePrivacyMode,
          });
        } finally {
          shown.mockRestore();
        }
      }
    );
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
    expect(peer).not.toMatch(/^\s+token:/m);
    expect(peer).toContain(
      '# Left out here: token. This is never available over this connection.'
    );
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

  it.each(['127.0.0.1', 'localhost'])(
    'lets an app on the computer of the user come back to %s on any free port',
    async hostname => {
      const desktop = await instance.clients.create(
        {
          name: 'Codex',
          redirectUri: `http://${hostname}:5555/callback`,
          maxAccess: 'read',
          enforcePrivacyMode: true,
        },
        'ada'
      );
      const clientId = desktop.client.clientId;

      for (const port of [5555, 49152]) {
        const redirectUri = `http://${hostname}:${port}/callback`;
        const { code, iss, verifier } = await authorize(instance, {
          clientId,
          redirectUri,
        });

        expect(iss).toBe(`${instance.host}/oauth`);

        const tokens = await token(
          instance,
          {
            grant_type: 'authorization_code',
            code: code ?? '',
            redirect_uri: redirectUri,
            code_verifier: verifier ?? '',
          },
          { clientId, secret: desktop.secret }
        );

        expect(tokens.status).toBe(200);
      }

      for (const redirectUri of [
        `http://${hostname}:49152/other`,
        `http://${hostname}:49152/callback?x=1`,
        `https://${hostname}:5555/callback`,
        'http://[::1]:5555/callback',
        'http://attacker.example:5555/callback',
      ]) {
        const result = await authorize(instance, { clientId, redirectUri });

        expect(result.code).toBeUndefined();
        expect(result.status).toBe(400);
      }

      await instance.clients.revoke(desktop.client.id);
    }
  );

  it('does not ignore the port of an address on the internet', async () => {
    const hosted = await instance.clients.create(
      {
        name: 'Hosted',
        redirectUri: 'https://chat.example.test:8443/callback',
        maxAccess: 'read',
        enforcePrivacyMode: true,
      },
      'ada'
    );
    const result = await authorize(instance, {
      clientId: hosted.client.clientId,
      redirectUri: 'https://chat.example.test/callback',
    });

    expect(result.code).toBeUndefined();
    expect(result.status).toBe(400);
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
    expect(
      instance.prisma.mcpOAuthArtifact.rows.filter(
        row => row['model'] === 'Grant' && row['accountId'] === 'ada'
      )
    ).toEqual([]);
  });

  it('does not let a client revoke the token of another client', async () => {
    const tokens = await connect(instance);
    const other = await instance.clients.create(
      {
        name: 'Other',
        redirectUri: REDIRECT_URI,
        maxAccess: McpAccess.dangerous,
        enforcePrivacyMode: true,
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
      'switches 2FA on',
      (user: Record<string, unknown>) =>
        Object.assign(user, { totpSecret: 'new-totp', totpEnabled: true }),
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
        enforcePrivacyMode: true,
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

  it('turns away bad tokens from a busy address, but never a good one', async () => {
    const limited = await startInstance({ writeEnabled: false, rateLimit: 8 });

    try {
      const tokens = await connect(limited);
      const statuses = [];

      for (let i = 0; i < 10; i++) {
        statuses.push((await rpc(limited, `bad-${i}`, 'tools/list')).status);
      }

      expect(statuses.slice(0, 8)).toEqual(Array(8).fill(401));
      expect(statuses.slice(8)).toEqual([429, 429]);
      expect(
        (await rpc(limited, tokens.access_token, 'tools/list')).status
      ).toBe(200);
    } finally {
      await limited.app.close();
      vi.stubEnv('HOST_URL', instance.host);
    }
  }, 30_000);

  it('says when to come back after too many requests', async () => {
    const limited = await startInstance({ writeEnabled: false, rateLimit: 1 });

    try {
      const url = `${limited.host}/oauth/.well-known/openid-configuration`;
      await fetch(url);
      const refused = await fetch(url);

      expect(refused.status).toBe(429);
      expect(refused.headers.get('retry-after')).toBe('60');
    } finally {
      await limited.app.close();
      vi.stubEnv('HOST_URL', instance.host);
    }
  }, 30_000);

  it('refuses an authorization request too long to store', async () => {
    const res = await fetch(
      `${instance.host}/oauth/auth?client_id=x&state=${'s'.repeat(5000)}`
    );

    expect(res.status).toBe(414);
  });

  it('refuses several messages in one request, which would count as one', async () => {
    const tokens = await connect(instance);
    const message = (id: number) => ({
      jsonrpc: '2.0',
      id,
      method: 'tools/list',
      params: {},
    });
    const res = await fetch(`${instance.host}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${tokens.access_token}`,
      },
      body: JSON.stringify([message(1), message(2)]),
    });

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600 },
    });
  });

  it('does not call a token invalid while the database is away', async () => {
    const tokens = await connect(instance);
    const down = vi
      .spyOn(instance.prisma.mcpOAuthArtifact, 'findUnique')
      .mockRejectedValue(new Error('connection refused'));

    try {
      const { status, challenge } = await rpc(
        instance,
        tokens.access_token,
        'tools/list'
      );

      expect(status).toBe(503);
      expect(challenge).toBeNull();
    } finally {
      down.mockRestore();
    }
    expect(
      (await rpc(instance, tokens.access_token, 'tools/list')).status
    ).toBe(200);
  });

  it('takes the client secret from the header or from the body', async () => {
    const exchange = async (secret: string) => {
      const { code, verifier } = await authorize(instance);

      return fetch(`${instance.host}/oauth/token`, {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: code ?? '',
          code_verifier: verifier ?? '',
          redirect_uri: REDIRECT_URI,
          client_id: instance.client.clientId,
          client_secret: secret,
        }),
      });
    };

    expect((await exchange(instance.client.secret)).status).toBe(200);
    expect((await exchange('wrong')).status).toBe(401);
  });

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

  it('refuses to finish a sign-in that another browser started', async () => {
    const attacker = new CookieBrowser();
    const victim = new CookieBrowser();
    const { interaction, uid } = await startSignIn(instance, attacker);

    victim.plant(attacker, /^_interaction/);
    await victim.go(interaction);
    const finish = await instance.oauth.approve(uid, sessionOf('ada'), [
      'mcp:read',
    ]);

    expect((await victim.go(finish)).status).toBe(400);
    expect((await attacker.go(finish)).headers.get('location')).not.toContain(
      'code='
    );
    const resumed = await attacker.go(`${instance.host}/oauth/auth/${uid}`);
    expect(resumed.headers.get('location') ?? '').not.toContain('code=');
  });

  it('refuses to finish a sign-in whose cookie belongs to another one', async () => {
    const attacker = new CookieBrowser();
    const victim = new CookieBrowser();
    const planted = await startSignIn(instance, attacker);
    const own = await startSignIn(instance, victim);

    victim.plant(attacker, /^_interaction/, { keepPath: true });
    const finish = await instance.oauth.approve(own.uid, sessionOf('ada'), [
      'mcp:read',
    ]);

    expect((await victim.go(finish)).status).toBe(400);
    const resumed = await attacker.go(
      `${instance.host}/oauth/auth/${planted.uid}`
    );
    expect(resumed.headers.get('location') ?? '').not.toContain('code=');
  });

  it('keeps the cookies of a sign-in away from scripts, plain http and other hosts', async () => {
    const secured = await startInstance({
      writeEnabled: false,
      hostURL: 'https://api.example',
    });

    try {
      const { uid, cookies } = await startSignIn(secured, new CookieBrowser());

      expect(cookies).toContainEqual(
        expect.stringMatching(new RegExp(`^__Host-mcp_${uid}=1; path=/; `))
      );
      expect(cookies.some(cookie => cookie.startsWith('_interaction='))).toBe(
        true
      );

      for (const cookie of cookies) {
        expect(cookie).toMatch(/; httponly/i);
        expect(cookie).toMatch(/; secure/i);
        expect(cookie).toMatch(/; samesite=lax/i);
        expect(cookie).not.toMatch(/; domain=/i);
      }
    } finally {
      await secured.app.close();
      vi.stubEnv('HOST_URL', instance.host);
    }
  }, 30_000);

  it('builds its addresses from HOST_URL, whatever the request claims', async () => {
    const url = `${instance.host}/.well-known/oauth-authorization-server/oauth`;
    const metadata = await fetch(url).then(r => r.json());
    const claimed = await fetch(url, {
      headers: {
        'x-forwarded-host': 'attacker.example',
        'x-forwarded-proto': 'https',
      },
    }).then(r => r.json());

    expect(claimed.token_endpoint).toBe(`${instance.host}/oauth/token`);
    expect(claimed).toEqual(metadata);
  });

  it('lets a second person connect in the same browser right after the first', async () => {
    const browser = new CookieBrowser();
    await connect(instance, { browser, userId: 'ada' });
    const bob = await connect(instance, { browser, userId: 'bob' });

    expect(
      textOf(
        await callTool(instance, bob.access_token, 'graphql_query', {
          query: '{ me }',
        })
      )
    ).toContain('bob@example.com');
  });

  it.each([
    ['impersonated', { impersonatedBy: 'admin@example.com' }],
    ['restricted', { restricted: true }],
    ['API token', { type: AuthSessionType.ApiToken }],
  ])('does not let an %s session approve', async (_, change) => {
    await expect(
      instance.oauth.approve(
        'any',
        { ...sessionOf('ada'), ...change } as AuthSession,
        ['mcp:read']
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('tells support staff signed in as someone else why they cannot connect', async () => {
    await expect(
      instance.oauth.approve(
        'any',
        {
          ...sessionOf('ada'),
          impersonatedBy: 'admin@example.com',
        } as AuthSession,
        ['mcp:read']
      )
    ).rejects.toThrow(SIGNED_IN_AS_SOMEONE_ELSE);
  });

  it('lets only a sign-in of the last 10 minutes approve, so an editor left open is not enough', async () => {
    await expect(
      instance.oauth.approve(
        'any',
        {
          ...sessionOf('ada'),
          createdAt: new Date(Date.now() - 11 * 60_000),
        } as AuthSession,
        ['mcp:read']
      )
    ).rejects.toThrow(MCP_SIGN_IN_AGAIN);
  });

  it.each(['preview', 'impersonation'])(
    'counts a %s session as no sign-in of the person',
    async origin => {
      await expect(
        instance.oauth.approve(
          'any',
          { ...sessionOf('ada'), origin } as AuthSession,
          ['mcp:read']
        )
      ).rejects.toThrow(MCP_SIGN_IN_AGAIN);
    }
  );

  it('connects an account with 2FA, but not one that should have it and has not set it up', async () => {
    for (const userId of ['flo', 'gus']) {
      await expect(connect(instance, { userId })).resolves.toMatchObject({
        access_token: expect.any(String),
      });
    }

    await expect(connect(instance, { userId: 'dan' })).rejects.toThrow(
      MCP_TWO_FACTOR_MISSING
    );
  });

  it('does not connect a client that was revoked between approving and returning', async () => {
    const { client } = await instance.clients.create(
      {
        name: 'Gone',
        redirectUri: REDIRECT_URI,
        maxAccess: McpAccess.read,
        enforcePrivacyMode: true,
      },
      'ada'
    );
    const approve = instance.oauth.approve.bind(instance.oauth);
    const spy = vi
      .spyOn(instance.oauth, 'approve')
      .mockImplementation(async (...args) => {
        const url = await approve(...args);
        await instance.clients.revoke(client.id);

        return url;
      });
    instance.audit.record.mockClear();

    try {
      const { code } = await authorize(instance, {
        userId: 'bob',
        clientId: client.clientId,
      });

      expect(code).toBeUndefined();
    } finally {
      spy.mockRestore();
    }

    expect(
      instance.prisma.mcpOAuthArtifact.rows.filter(
        row => row['model'] === 'Grant' && row['clientId'] === client.clientId
      )
    ).toEqual([]);
    expect(instance.audit.record).not.toHaveBeenCalled();
  });

  it('does not connect someone who lost the editor between approving and returning', async () => {
    const eve = instance.prisma.user.rows.find(row => row['id'] === 'eve');
    assert.ok(eve);
    const approve = instance.oauth.approve.bind(instance.oauth);
    eve['roleIDs'] = ['login-only'];
    const spy = vi
      .spyOn(instance.oauth, 'approve')
      .mockImplementation(async (...args) => {
        const url = await approve(...args);
        eve['roleIDs'] = [];

        return url;
      });

    try {
      expect((await authorize(instance, { userId: 'eve' })).error).toBe(
        'access_denied'
      );
    } finally {
      spy.mockRestore();
      eve['roleIDs'] = [];
    }
  });

  it('records who connected which client and how far it may go', async () => {
    instance.audit.record.mockClear();
    const tokens = await connect(instance, { userId: 'bob' });
    const { session } = (await instance.oauth.verifyAccessToken(
      tokens.access_token
    ))!;

    expect(instance.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        mutation: 'mcp:connect:read',
        action: 'create',
        entity: 'McpConnection',
        recordId: instance.client.clientId,
        userId: 'bob',
        tokenName: 'Open WebUI',
        sessionId: session.id,
        success: true,
      })
    );
  });

  describe('while an admin has paused the client', () => {
    const PAUSED =
      /^An administrator of \S+ has paused this application\. Nothing was done\. Tell the person: it works again once an administrator resumes it\.$/;
    const CANNOT_CONNECT =
      /^An administrator of \S+ has paused this application\. It can connect again once they resume it\.$/;
    const pause = () => instance.clients.pause(instance.client.id);
    const resume = () => instance.clients.resume(instance.client.id);
    const me = async (accessToken: string) =>
      textOf(
        await callTool(instance, accessToken, 'graphql_query', {
          query: '{ me }',
        })
      );

    afterEach(resume);

    it('runs no tool and no GraphQL, and says why in an answer that keeps the tokens', async () => {
      const tokens = await connect(instance);
      const executor = (['run', 'ask', 'describe'] as const).map(method =>
        vi.spyOn(GraphqlExecutor.prototype, method)
      );

      await pause();

      try {
        for (const [name, args] of [
          ['graphql_query', { query: '{ me }' }],
          ['get_schema', {}],
          ['search', { query: 'budget' }],
        ] as const) {
          const { status, challenge, body } = await rpc(
            instance,
            tokens.access_token,
            'tools/call',
            { name, arguments: args }
          );

          expect(status).toBe(200);
          expect(challenge).toBeNull();
          expect(body.result.isError).toBe(true);
          expect(body.result.content[0].text).toMatch(PAUSED);
        }

        expect(
          (await rpc(instance, tokens.access_token, 'tools/list')).status
        ).toBe(200);

        for (const spy of executor) {
          expect(spy).not.toHaveBeenCalled();
        }
      } finally {
        executor.forEach(spy => spy.mockRestore());
      }
    });

    it('works again with the same token once resumed', async () => {
      const tokens = await connect(instance);

      await pause();
      expect(await me(tokens.access_token)).toMatch(PAUSED);

      await resume();
      expect(JSON.parse(await me(tokens.access_token))).toEqual({
        data: { me: 'ada@example.com' },
      });
    });

    it('keeps refreshing tokens, so resuming needs no new sign-in', async () => {
      const tokens = await connect(instance);

      await pause();
      const refreshed = await token(instance, {
        grant_type: 'refresh_token',
        refresh_token: tokens.refresh_token,
      });

      expect(refreshed.status).toBe(200);
      expect(await me(refreshed.body.access_token)).toMatch(PAUSED);

      await resume();
      expect(JSON.parse(await me(refreshed.body.access_token))).toEqual({
        data: { me: 'ada@example.com' },
      });
    });

    it('lets nobody connect it anew, on a page that says why', async () => {
      await pause();
      instance.audit.record.mockClear();
      const grants = artifacts(instance, 'Grant').length;

      const answer = await authorize(instance, { userId: 'bob' });

      expect(answer.status).toBe(403);
      expect(answer.body).toMatch(CANNOT_CONNECT);
      expect(artifacts(instance, 'Grant')).toHaveLength(grants);
      expect(instance.audit.record).not.toHaveBeenCalled();
    });

    it('refuses the approval with a reason the editor recognises when it was paused after the request started', async () => {
      const approve = instance.oauth.approve.bind(instance.oauth);
      const handoff = vi.spyOn(EditorHandoffLoginProvider.prototype, 'handoff');
      const spy = vi
        .spyOn(instance.oauth, 'approve')
        .mockImplementation(async (...args) => {
          await pause();

          return approve(...args);
        });
      const grants = artifacts(instance, 'Grant').length;

      try {
        const refusal = await authorize(instance, { userId: 'bob' }).catch(
          (error: unknown) => error
        );

        expect(refusal).toBeInstanceOf(ForbiddenException);
        expect((refusal as Error).message).toBe(MCP_CLIENT_PAUSED);
        expect(handoff).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
        handoff.mockRestore();
      }

      expect(artifacts(instance, 'Grant')).toHaveLength(grants);
    });

    it('does not connect it when it was paused between approving and returning', async () => {
      const approve = instance.oauth.approve.bind(instance.oauth);
      const spy = vi
        .spyOn(instance.oauth, 'approve')
        .mockImplementation(async (...args) => {
          const url = await approve(...args);
          await pause();

          return url;
        });
      instance.audit.record.mockClear();
      const grants = artifacts(instance, 'Grant').length;

      try {
        const answer = await authorize(instance, { userId: 'bob' });

        expect(answer.code).toBeUndefined();
        expect(answer.status).toBe(403);
        expect(answer.body).toMatch(CANNOT_CONNECT);
      } finally {
        spy.mockRestore();
      }

      expect(artifacts(instance, 'Grant')).toHaveLength(grants);
      expect(instance.audit.record).not.toHaveBeenCalled();
    });
  });

  it('lets browsers in from the origins that are allowed by name', async () => {
    vi.stubEnv('MCP_ALLOWED_ORIGINS', 'https://inspector.example');
    const open = await startInstance({ writeEnabled: false });

    try {
      const from = (origin: string) =>
        fetch(`${open.host}/mcp`, { method: 'POST', headers: { origin } });

      expect((await from('https://inspector.example')).status).toBe(401);
      expect((await from('https://attacker.example')).status).toBe(403);
    } finally {
      await open.app.close();
      vi.stubEnv('MCP_ALLOWED_ORIGINS', '');
      vi.stubEnv('HOST_URL', instance.host);
    }
  }, 30_000);

  it('stops at once although a client keeps a stream open', async () => {
    const closing = await startInstance({ writeEnabled: false });
    const { McpServerService } = await import('./server/mcp-server.service');
    const close = vi.spyOn(closing.app.get(McpServerService).handler, 'close');

    await closing.app.close();
    vi.stubEnv('HOST_URL', instance.host);

    expect(close).toHaveBeenCalledOnce();
  }, 30_000);

  it('says that its tools never change, so a client keeps no stream open to hear it', async () => {
    const tokens = await connect(instance);
    const { status, body } = await rpc(
      instance,
      tokens.access_token,
      'initialize',
      {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'spec', version: '1.0.0' },
      }
    );

    expect(status).toBe(200);
    expect(body.result.capabilities.tools).toEqual({ listChanged: false });
  });

  it('keeps a client that ignores 429 away from the database', async () => {
    const limited = await startInstance({ writeEnabled: false, rateLimit: 8 });

    try {
      const tokens = await connect(limited);
      const verify = vi.spyOn(limited.oauth, 'verifyAccessToken');
      const answers = [];

      for (let i = 0; i < 19; i++) {
        answers.push(await ping(limited, tokens.access_token));
      }

      expect(answers.map(({ status }) => status)).toEqual([
        ...Array(8).fill(200),
        ...Array(11).fill(429),
      ]);
      expect(answers.at(-1)?.retryAfter).toBe('60');
      expect(verify).toHaveBeenCalledTimes(16);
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

describe('/mcp limits for everyone on one replica', () => {
  let instance: Instance | undefined;

  afterEach(async () => {
    await instance?.app.close();
    instance = undefined;
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  const connectWith = async (
    on: Instance,
    client: { clientId: string; secret: string },
    userId = 'ada'
  ) => {
    const { code, verifier } = await authorize(on, {
      userId,
      clientId: client.clientId,
    });
    const { body } = await token(
      on,
      {
        grant_type: 'authorization_code',
        code: code ?? '',
        code_verifier: verifier ?? '',
        redirect_uri: REDIRECT_URI,
        resource: `${on.host}/mcp`,
      },
      client
    );

    return body.access_token as string;
  };

  it('refuses more than the total per minute, whoever asks, and asks to come back in 10 s', async () => {
    instance = await startInstance({
      writeEnabled: false,
      totalRateLimit: 4,
      clientRateLimit: 100,
    });
    const ada = (await connect(instance)).access_token;
    const cleo = (await connect(instance, { userId: 'cleo' })).access_token;
    const answers = [];

    for (const accessToken of [ada, cleo, ada, cleo, cleo]) {
      answers.push(await ping(instance, accessToken));
    }

    expect(answers).toEqual([
      ...Array(4).fill({ status: 200, retryAfter: null }),
      { status: 429, retryAfter: '10' },
    ]);
    expect(
      (await instance.app.get(McpLoadService).read(1)).clients
    ).toMatchObject([
      {
        clientId: instance.client.clientId,
        lastHour: { refused: 1 },
      },
    ]);
  }, 30_000);

  it('refuses more than one application may use of the total, and lets another one in', async () => {
    instance = await startInstance({
      writeEnabled: false,
      totalRateLimit: 100,
      clientRateLimit: 3,
    });
    const other = await instance.clients.create(
      {
        name: 'We.Assist',
        redirectUri: REDIRECT_URI,
        maxAccess: McpAccess.read,
        enforcePrivacyMode: true,
      },
      'ada'
    );
    const ada = (await connect(instance)).access_token;
    const cleo = (await connect(instance, { userId: 'cleo' })).access_token;
    const elsewhere = await connectWith(instance, {
      clientId: other.client.clientId,
      secret: other.secret,
    });
    const answers = [];

    for (const accessToken of [ada, cleo, ada, cleo]) {
      answers.push(await ping(instance, accessToken));
    }

    expect(answers).toEqual([
      ...Array(3).fill({ status: 200, retryAfter: null }),
      { status: 429, retryAfter: '10' },
    ]);
    expect(await ping(instance, elsewhere)).toEqual({
      status: 200,
      retryAfter: null,
    });
  }, 30_000);

  it('still holds each person to their own limit, and asks them to come back in a minute', async () => {
    instance = await startInstance({ writeEnabled: false, rateLimit: 10 });
    const ada = (await connect(instance)).access_token;
    const cleo = (await connect(instance, { userId: 'cleo' })).access_token;
    const answers = [];

    for (let i = 0; i < 11; i++) {
      answers.push(await ping(instance, ada));
    }

    expect(answers.slice(0, 10).map(({ status }) => status)).toEqual(
      Array(10).fill(200)
    );
    expect(answers[10]).toEqual({ status: 429, retryAfter: '60' });
    expect((await ping(instance, cleo)).status).toBe(200);
  }, 30_000);
});

describe('the gate around tool calls', () => {
  const slowSchema = buildSchema(`
    type Query {
      me: String
      slow: String
    }
  `);
  let instance: Instance;
  let entered = deferred();
  let open = deferred();

  fieldsOf(slowSchema.getQueryType())['me'].resolve = () => 'me';
  fieldsOf(slowSchema.getQueryType())['slow'].resolve = async () => {
    entered.resolve();
    await open.promise;

    return 'done';
  };

  beforeAll(async () => {
    vi.stubEnv('MCP_MAX_RUNNING_TOOLS', '2');
    vi.stubEnv('MCP_MAX_RUNNING_TOOLS_PER_USER', '1');
    instance = await startInstance({
      writeEnabled: false,
      graphqlSchema: slowSchema,
    });
  }, 30_000);

  beforeEach(() => {
    entered = deferred();
    open = deferred();
  });

  afterEach(() => open.resolve());

  afterAll(async () => {
    await instance?.app.close();
    vi.unstubAllEnvs();
  });

  const settledWithin = async (promise: Promise<unknown>, ms: number) => {
    let done = false;
    void promise.then(() => (done = true));
    await new Promise(resolve => setTimeout(resolve, ms));

    return done;
  };

  it('lets one person run one tool call at a time; the next, get_schema too, waits for its turn', async () => {
    const { access_token } = await connect(instance);
    const first = callTool(instance, access_token, 'graphql_query', {
      query: '{ slow }',
    });
    await entered.promise;
    const second = callTool(instance, access_token, 'get_schema', {
      fields: ['slow'],
    });

    expect(await settledWithin(second, 300)).toBe(false);
    expect(await instance.app.get(McpLoadService).read(1)).toMatchObject({
      running: 1,
      waiting: 1,
      capacity: 2,
    });

    open.resolve();

    expect(JSON.parse(textOf(await first))).toEqual({
      data: { slow: 'done' },
    });
    expect((await second).result?.isError).toBeFalsy();
  });

  it('lets another person in meanwhile, up to the total', async () => {
    const ada = await connect(instance);
    const cleo = await connect(instance, { userId: 'cleo' });
    const first = callTool(instance, ada.access_token, 'graphql_query', {
      query: '{ slow }',
    });
    await entered.promise;

    expect(
      await settledWithin(
        callTool(instance, cleo.access_token, 'graphql_query', {
          query: '{ me }',
        }),
        1000
      )
    ).toBe(true);

    open.resolve();
    await first;
  });

  it('refuses when it is full, says that nothing was done, and runs nothing', async () => {
    const { access_token } = await connect(instance);
    const load = instance.app.get(McpLoadService);
    const refusedBefore =
      (await load.read(1)).clients[0]?.lastHour.refused ?? 0;
    const enter = vi
      .spyOn(ToolGate.prototype, 'enter')
      .mockRejectedValueOnce(new LoadRefused(BUSY));
    const run = vi.spyOn(GraphqlExecutor.prototype, 'run');

    try {
      const answer = await callTool(instance, access_token, 'graphql_query', {
        query: '{ me }',
      });

      expect(answer.result?.isError).toBe(true);
      expect(textOf(answer)).toBe(
        'Too much is running at the moment; nothing was done. Wait a moment, then try again.'
      );
      expect(run).not.toHaveBeenCalled();
      expect((await load.read(1)).clients[0].lastHour.refused).toBe(
        refusedBefore + 1
      );
    } finally {
      enter.mockRestore();
      run.mockRestore();
    }
  });

  it('counts the calls of each application for the load display, never what was asked or answered', async () => {
    const { access_token } = await connect(instance);
    const load = instance.app.get(McpLoadService);
    const before = (await load.read(1)).clients[0]?.lastHour ?? {
      calls: 0,
      errors: 0,
    };

    await callTool(instance, access_token, 'graphql_query', {
      query: '{ me }',
    });
    await callTool(instance, access_token, 'graphql_query', {
      query: '{ nothingLikeThis }',
    });

    const answer = await load.read(1);

    expect(answer.clients).toHaveLength(1);
    expect(answer.clients[0]).toMatchObject({
      clientId: instance.client.clientId,
      lastHour: { calls: before.calls + 2, errors: before.errors + 1 },
    });
    expect(JSON.stringify(answer)).not.toMatch(/nothingLikeThis|"me"/);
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
    expect(mutate.description).toContain(
      'slug, tagIds, hidden, shared, paywall and likes change on the live site at once'
    );
    expect(mutate.description).toContain('blocks(onlyDisplayed: false)');
  });

  it('names every scope in the 401, since Claude asks for nothing else', async () => {
    const { status, challenge } = await rpc(instance, undefined, 'tools/list');

    expect(status).toBe(401);
    expect(challenge).toContain('scope="mcp:read mcp:write mcp:dangerous"');
  });

  it('has no tool for mutations without mcp:write', async () => {
    const tokens = await connect(instance, { scope: 'mcp:read' });
    const { body } = await rpc(instance, tokens.access_token, 'tools/list');
    const answer = await callTool(
      instance,
      tokens.access_token,
      'graphql_mutate',
      { query: 'mutation { renameMe(name: "x") }' }
    );

    expect(tokens.scope).toBe('mcp:read');
    expect(body.result.tools.map(({ name }: { name: string }) => name)).toEqual(
      [
        'search',
        'fetch',
        'statistics',
        'comments',
        'design',
        'get_schema',
        'graphql_query',
      ]
    );
    expect(textOf(answer)).toMatch(/graphql_mutate/);
    expect(textOf(answer)).not.toContain('renameMe');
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
      expect(textOf(write)).not.toContain('"data"');
    }
  });

  it.each([
    [['mcp:read', 'mcp:write'], /Cannot query field "updateUserRole"/],
    [['mcp:read', 'mcp:write', 'mcp:dangerous'], /"updateUserRole":"admin"/],
  ])(
    'runs a risky mutation only for a connection allowed dangerous writing: %j',
    async (allowed, expected) => {
      const tokens = await connect(instance, {
        scope: 'mcp:read mcp:write mcp:dangerous',
        allowed,
      });
      const answer = await callTool(
        instance,
        tokens.access_token,
        'graphql_mutate',
        { query: 'mutation { updateUserRole(id: "admin") }' }
      );

      expect(tokens.scope).toBe(allowed.join(' '));
      expect(textOf(answer)).toMatch(expected);
    }
  );

  it('runs no mutation while the client is paused, and runs it again once resumed', async () => {
    const tokens = await connect(instance, {
      scope: 'mcp:read mcp:write mcp:dangerous',
      allowed: ['mcp:read', 'mcp:write', 'mcp:dangerous'],
    });
    const mutate = () =>
      callTool(instance, tokens.access_token, 'graphql_mutate', {
        query: 'mutation { updateUserRole(id: "admin") }',
      });
    const executor = (['run', 'ask'] as const).map(method =>
      vi.spyOn(GraphqlExecutor.prototype, method)
    );

    await instance.clients.pause(instance.client.id);

    try {
      const answer = await mutate();

      expect(answer.result?.isError).toBe(true);
      expect(textOf(answer)).toMatch(
        /^An administrator of \S+ has paused this application\. Nothing was done\./
      );
      for (const spy of executor) {
        expect(spy).not.toHaveBeenCalled();
      }
    } finally {
      executor.forEach(spy => spy.mockRestore());
      await instance.clients.resume(instance.client.id);
    }

    expect(textOf(await mutate())).toMatch(/"updateUserRole":"admin"/);
  });

  it.each([
    ['mcp:write', ['mcp:read'], 'mcp:read mcp:write', 'mcp:read'],
    [
      'mcp:write',
      ['mcp:read', 'mcp:write'],
      'mcp:read mcp:write',
      'mcp:read mcp:write',
    ],
    [
      'mcp:dangerous',
      ['mcp:read', 'mcp:write'],
      'mcp:read mcp:write mcp:dangerous',
      'mcp:read mcp:write',
    ],
    ['offline_access', ['mcp:read'], 'mcp:read', 'mcp:read'],
    ['offline_access', ['mcp:dangerous'], 'mcp:read', 'mcp:read'],
    [
      'mcp:read mcp:write',
      ['mcp:write'],
      'mcp:read mcp:write',
      'mcp:read mcp:write',
    ],
    [
      'mcp:read mcp:write mcp:dangerous',
      ['mcp:dangerous'],
      'mcp:read mcp:write mcp:dangerous',
      'mcp:read mcp:write mcp:dangerous',
    ],
  ])(
    'always includes the levels below: asked for "%s", allowed %j',
    async (scope, allowed, offered, expected) => {
      const shown = vi.spyOn(instance.oauth, 'authorizationRequest');
      const tokens = await connect(instance, { scope, allowed });
      const request = await shown.mock.results[0].value;
      shown.mockRestore();

      expect(request.scopes).toEqual(offered.split(' '));
      expect(tokens.scope.split(' ').sort()).toEqual(
        expected.split(' ').sort()
      );
      expect(
        (await rpc(instance, tokens.access_token, 'tools/list')).status
      ).toBe(200);
    }
  );

  it('still reads when a client refreshes with only the scope it was set up with', async () => {
    const tokens = await connect(instance, {
      scope: 'mcp:write',
      allowed: ['mcp:read', 'mcp:write'],
    });
    const refreshed = await token(instance, {
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      scope: 'mcp:write',
    });

    expect(refreshed.status).toBe(200);
    expect(
      (await rpc(instance, refreshed.body.access_token, 'tools/list')).status
    ).toBe(200);
  });

  it('only reads after a refresh that asks for nothing but offline_access', async () => {
    const tokens = await connect(instance, {
      scope: 'mcp:write offline_access',
      prompt: 'consent',
      allowed: ['mcp:read', 'mcp:write'],
    });
    const refreshed = await token(instance, {
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      scope: 'offline_access',
    });
    const { status, body } = await rpc(
      instance,
      refreshed.body.access_token,
      'tools/list'
    );

    expect(refreshed.status).toBe(200);
    expect(status).toBe(200);
    expect(body.result.tools.map(({ name }: { name: string }) => name)).toEqual(
      [
        'search',
        'fetch',
        'statistics',
        'comments',
        'design',
        'get_schema',
        'graphql_query',
      ]
    );
  });

  it.each([
    ['mcp:read', []],
    ['mcp:read mcp:write', ['renameMe']],
    ['mcp:read mcp:write mcp:dangerous', ['renameMe', 'updateUserRole']],
  ])(
    'describes only the mutations a connection may run: %s',
    async (scope, expected) => {
      const tokens = await connect(instance, { scope });
      const described = textOf(
        await callTool(instance, tokens.access_token, 'get_schema', {})
      );

      expect(described).toContain('users');
      expect(
        ['renameMe', 'updateUserRole', 'createApiToken'].filter(name =>
          described.includes(name)
        )
      ).toEqual(expected);
    }
  );

  it('never runs a mutation that would answer with personal data in privacy mode', async () => {
    const scope = 'mcp:read mcp:write';
    const mutate = ({ access_token }: { access_token: string }) =>
      callTool(instance, access_token, 'graphql_mutate', {
        query: 'mutation { touchUser { id email } }',
      });
    touchUser.mockClear();

    const refused = await mutate(
      await connect(instance, { scope, privacyMode: true })
    );

    expect(refused.result?.isError).toBe(true);
    expect(textOf(refused)).toMatch(/Cannot query field "email"/);
    expect(touchUser).not.toHaveBeenCalled();

    expect(textOf(await mutate(await connect(instance, { scope })))).toContain(
      'someone@example.com'
    );
    expect(touchUser).toHaveBeenCalledOnce();
  });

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

  it('takes writing away from a running connection once its client may only read', async () => {
    const tokens = await connect(instance, { scope: 'mcp:read mcp:write' });
    const row = instance.prisma.mcpClient.rows[0];
    row['maxAccess'] = 'read';

    try {
      const { body } = await rpc(instance, tokens.access_token, 'tools/list');

      expect(
        body.result.tools.map(({ name }: { name: string }) => name)
      ).not.toContain('graphql_mutate');
    } finally {
      row['maxAccess'] = 'dangerous';
    }
  });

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

  describe('when someone connects the same client again', () => {
    const scope = 'mcp:read mcp:write mcp:dangerous';
    const refresh = (refreshToken: string) =>
      token(instance, {
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      });
    const statusOf = async (accessToken: string) =>
      (await rpc(instance, accessToken, 'tools/list')).status;

    it('ends the earlier connection, so a lower level really is lower', async () => {
      const before = await connect(instance, { scope });
      const after = await connect(instance, { scope, allowed: ['mcp:read'] });

      expect(await statusOf(before.access_token)).toBe(401);
      expect((await refresh(before.refresh_token)).body.error).toBe(
        'invalid_grant'
      );
      expect(await statusOf(after.access_token)).toBe(200);
      expect((await refresh(after.refresh_token)).body.scope).toBe('mcp:read');
      expect(
        artifacts(instance, 'Grant').filter(
          row =>
            row['accountId'] === 'ada' &&
            row['clientId'] === instance.client.clientId
        )
      ).toHaveLength(1);
    });

    it('leaves the connections of other people and other clients alone', async () => {
      const bob = await connect(instance, { scope, userId: 'bob' });
      const { client, secret } = await instance.clients.create(
        {
          name: 'Second client',
          redirectUri: REDIRECT_URI,
          maxAccess: McpAccess.read,
          enforcePrivacyMode: true,
        },
        'ada'
      );
      const saved = instance.client;
      instance.client = { id: client.id, clientId: client.clientId, secret };
      const elsewhere = await connect(instance).finally(() => {
        instance.client = saved;
      });

      await connect(instance, { scope });

      expect(await statusOf(bob.access_token)).toBe(200);
      expect(await statusOf(elsewhere.access_token)).toBe(200);
    });

    it('keeps the earlier connection when the new one is not finished', async () => {
      const before = await connect(instance, { scope });

      await expect(
        authorize(instance, { scope, allowed: [] })
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(await statusOf(before.access_token)).toBe(200);
    });
  });

  it('runs a mutation with mcp:write and records it in the audit log without its payload', async () => {
    const tokens = await connect(instance, { scope: 'mcp:read mcp:write' });
    const answer = await callTool(
      instance,
      tokens.access_token,
      'graphql_mutate',
      {
        query: 'mutation Harmless($name: String!) { renameMe(name: $name) }',
        variables: { name: 'payload-value' },
      }
    );

    expect(JSON.parse(textOf(answer))).toEqual({
      data: { renameMe: 'payload-value' },
    });
    await vi.waitFor(() => expect(instance.audit.record).toHaveBeenCalled());
    expect(instance.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        mutation: 'mcp:renameMe',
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
        redirectHost: new URL(REDIRECT_URI).host,
      });
      expect(tokens.scope).toBe('mcp:read mcp:write');
    } finally {
      await limited.app.close();
    }
  });

  it('refuses a denied mutation, whatever was allowed', async () => {
    const tokens = await connect(instance, {
      scope: 'mcp:read mcp:write mcp:dangerous',
    });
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

describe('the tools for content over HTTP', () => {
  const id = 'clx4k2p1c0000qzrmn831i7rn';
  const patched = vi.fn();
  let instance: Instance;
  let listArticles: () => unknown;

  beforeAll(async () => {
    const graphqlSchema = buildSchema(
      readFileSync(
        join(__dirname, '../../../../../apps/api-example/schema-v2.graphql'),
        'utf8'
      )
    );
    const revision = {
      id: 'r1',
      title: 'Budget',
      authors: [],
      createdAt: '2026-12-01T12:00:00Z',
      blocks: [
        {
          __typename: 'RichTextBlock',
          richText: {
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Geheimer Text.' }],
              },
            ],
          },
        },
      ],
    };
    const article = {
      id,
      url: 'https://example.com/a/budget',
      hidden: false,
      tags: [],
      published: null,
      latest: revision,
    };
    const query = fieldsOf(graphqlSchema.getQueryType());

    const allArticles = () => ({ totalCount: 1, nodes: [article] });

    listArticles = allArticles;
    query['article'].resolve = () => article;
    query['articles'].resolve = () => listArticles();
    fieldsOf(graphqlSchema.getMutationType())['patchArticle'].resolve = (
      _,
      input
    ) => {
      patched(input);

      return { ...article, latest: { ...revision, id: 'r2' } };
    };
    instance = await startInstance({ writeEnabled: true, graphqlSchema });
  }, 30_000);

  afterAll(async () => {
    await instance?.app.close();
    vi.unstubAllEnvs();
  });

  const connectWriter = () =>
    connect(instance, {
      userId: 'cleo',
      scope: 'mcp:read mcp:write',
      privacyMode: true,
    });

  it('offers few tools, described for small models', async () => {
    const { access_token } = await connectWriter();
    const { body } = await rpc(instance, access_token, 'tools/list');
    const tools = body.result.tools as {
      name: string;
      description: string;
      inputSchema: { properties: Record<string, unknown> };
      outputSchema?: object;
      annotations: object;
    }[];

    expect(
      tools.map(({ name, outputSchema }) => [name, !!outputSchema])
    ).toEqual([
      ['search', true],
      ['fetch', true],
      ['statistics', true],
      ['comments', true],
      ['design', true],
      ['save_draft', true],
      ['publish', true],
      ['unpublish', true],
      ['upload_image', true],
      ['moderate_comments', true],
      ['get_schema', false],
      ['graphql_query', false],
      ['graphql_mutate', false],
    ]);
    expect(
      tools.find(({ name }) => name === 'save_draft')?.annotations
    ).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(
      tools
        .filter(({ name }) => name !== 'graphql_mutate')
        .filter(({ description }) => description.length > 800)
    ).toEqual([]);
  });

  it('lets only a connection allowed dangerous writing change the design', async () => {
    const namesOf = async (scope: string) => {
      const { access_token } = await connect(instance, { scope });
      const { body } = await rpc(instance, access_token, 'tools/list');

      return body.result.tools as { name: string; annotations: object }[];
    };

    expect(
      (await namesOf('mcp:read mcp:write')).map(({ name }) => name)
    ).not.toContain('change_design');
    expect(
      (await namesOf('mcp:read mcp:write mcp:dangerous')).find(
        ({ name }) => name === 'change_design'
      )?.annotations
    ).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });

  it('answers with the same data as text and as structure', async () => {
    const { access_token } = await connectWriter();
    const { result } = await callTool(instance, access_token, 'fetch', {
      id: `article:${id}`,
      version: 'Draft',
      part: null,
    });

    expect(result?.isError).toBeFalsy();
    expect(result?.content).toHaveLength(1);
    expect(JSON.parse(result?.content[0].text ?? '')).toEqual(
      result?.structuredContent
    );
    expect(result?.structuredContent).toMatchObject({
      id: `article:${id}`,
      text: 'Geheimer Text.',
      metadata: { revision: 'r1' },
    });
  });

  it('names an argument that does not exist', async () => {
    const { access_token } = await connectWriter();
    const answer = await callTool(instance, access_token, 'search', {
      query: 'x',
      limit: 5,
    });

    expect(answer.result?.isError).toBe(true);
    expect(textOf(answer)).toMatch(/no argument limit.*query, type/);
  });

  it('shows in the audit log who changed an article with which application', async () => {
    const { access_token } = await connectWriter();
    instance.audit.record.mockClear();

    const { result } = await callTool(instance, access_token, 'save_draft', {
      id: `article:${id}`,
      edits: [{ find: 'Geheimer', replace: 'Offener' }],
    });

    expect(result?.isError).toBeFalsy();
    expect(patched).toHaveBeenCalledWith(
      expect.objectContaining({ id, baseRevisionId: 'r1' })
    );
    await vi.waitFor(() =>
      expect(instance.audit.record).toHaveBeenCalledTimes(1)
    );
    expect(instance.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        mutation: 'mcp:patchArticle',
        userId: 'cleo',
        sessionId: expect.stringMatching(/^mcp:/),
        tokenName: 'Open WebUI',
        success: true,
      })
    );
    expect(JSON.stringify(instance.audit.record.mock.calls)).not.toContain(
      'Offener'
    );
  });

  it('shows in the audit log that a change failed', async () => {
    const { access_token } = await connectWriter();
    instance.audit.record.mockClear();
    patched.mockImplementationOnce(() => {
      throw new GraphQLError('The newest revision is r9, not r1.');
    });

    const answer = await callTool(instance, access_token, 'save_draft', {
      id: `article:${id}`,
      title: 'Neu',
    });

    expect(answer.result?.isError).toBe(true);
    expect(textOf(answer)).toContain('The newest revision is r9');
    await vi.waitFor(() =>
      expect(instance.audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          mutation: 'mcp:patchArticle',
          userId: 'cleo',
          success: false,
        })
      )
    );
  });

  it('stops asking once the application hangs up', async () => {
    const { access_token } = await connectWriter();
    const ask = vi.spyOn(GraphqlExecutor.prototype, 'ask');
    const listed = listArticles;
    const search = (signal?: AbortSignal) =>
      fetch(`${instance.host}/mcp`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          authorization: `Bearer ${access_token}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: ++ids,
          method: 'tools/call',
          params: { name: 'search', arguments: { query: 'Budget' } },
        }),
        signal,
      }).then(readRpc);

    try {
      expect((await search()).result.isError).toBeFalsy();
      const whole = ask.mock.calls.length;
      ask.mockClear();

      const entered = deferred();
      const open = deferred();
      listArticles = async () => {
        entered.resolve();
        await open.promise;

        return listed();
      };
      const abort = new AbortController();
      const hungUp = search(abort.signal).catch(error => error);

      await entered.promise;
      const before = ask.mock.calls.length;
      abort.abort();
      expect(await hungUp).toBeInstanceOf(Error);
      await new Promise(resolve => setTimeout(resolve, 100));
      open.resolve();
      await new Promise(resolve => setTimeout(resolve, 300));

      expect(before).toBeLessThan(whole);
      expect(ask.mock.calls.length).toBe(before);
    } finally {
      listArticles = listed;
      ask.mockRestore();
    }
  });

  it('lets nobody save who may not write in the editor', async () => {
    const { access_token } = await connect(instance, {
      userId: 'bob',
      scope: 'mcp:read mcp:write',
    });
    instance.audit.record.mockClear();
    patched.mockClear();

    const answer = await callTool(instance, access_token, 'save_draft', {
      id: `article:${id}`,
      title: 'Neu',
    });

    expect(answer.result?.isError).toBe(true);
    expect(textOf(answer)).toMatch(/may not change articles/);
    expect(patched).not.toHaveBeenCalled();
  });
});

describe('a tool answer too long for the limit', () => {
  const id = 'clx4k2p1c0000qzrmn831i7rn';
  let instance: Instance;

  beforeAll(async () => {
    const graphqlSchema = buildSchema(
      readFileSync(
        join(__dirname, '../../../../../apps/api-example/schema-v2.graphql'),
        'utf8'
      )
    );

    fieldsOf(graphqlSchema.getQueryType())['article'].resolve = () => ({
      id,
      url: 'https://example.com/a/budget',
      hidden: false,
      tags: [],
      published: null,
      latest: {
        id: 'r1',
        title: 'Budget',
        authors: [],
        createdAt: '2026-12-01T12:00:00Z',
        blocks: [],
      },
    });
    vi.stubEnv('MCP_MAX_RESPONSE_BYTES', '60');
    instance = await startInstance({ writeEnabled: false, graphqlSchema });
  }, 30_000);

  afterAll(async () => {
    await instance?.app.close();
    vi.unstubAllEnvs();
  });

  it('is an error that says to ask for less, not a broken answer', async () => {
    const { access_token } = await connect(instance, { userId: 'cleo' });
    const answer = await callTool(instance, access_token, 'fetch', {
      id: `article:${id}`,
      version: 'draft',
    });

    expect(answer.error).toBeUndefined();
    expect(answer.result?.isError).toBe(true);
    expect(answer.result).not.toHaveProperty('structuredContent');
    expect(textOf(answer)).toBe(
      'The answer is too long. Ask for less: fewer results, a smaller page or one part of the text.'
    );
  });
});

describe('what graphql_mutate holds back over HTTP', () => {
  const sent = vi.fn();
  const deleted = vi.fn();
  const created = vi.fn();
  let instance: Instance;

  beforeAll(async () => {
    const graphqlSchema = buildSchema(
      readFileSync(
        join(__dirname, '../../../../../apps/api-example/schema-v2.graphql'),
        'utf8'
      )
    );

    fieldsOf(graphqlSchema.getQueryType())['mailSendRecipientPreview'].resolve =
      () => ({ count: 12, userCount: 11, withoutAddressCount: 0 });
    fieldsOf(graphqlSchema.getMutationType())['createMailSendJob'].resolve = (
      _,
      { input }
    ) => {
      sent(input);

      return { id: 'job1' };
    };
    fieldsOf(graphqlSchema.getQueryType())['tag'].resolve = () => ({
      tag: 'Politik',
      type: 'Article',
    });
    fieldsOf(graphqlSchema.getQueryType())['articles'].resolve = () => ({
      totalCount: 223,
      nodes: [],
    });
    fieldsOf(graphqlSchema.getMutationType())['deleteTag'].resolve = (
      _,
      { id }
    ) => {
      deleted(id);

      return { id };
    };
    fieldsOf(graphqlSchema.getMutationType())['createEvent'].resolve = (
      _,
      { name }
    ) => {
      created(name);

      return { id: 'e1' };
    };
    instance = await startInstance({ writeEnabled: true, graphqlSchema });
  }, 30_000);

  afterAll(async () => {
    await instance?.app.close();
    vi.unstubAllEnvs();
  });

  const send = (accessToken: string, confirm?: number) =>
    callTool(instance, accessToken, 'graphql_mutate', {
      query:
        'mutation { createMailSendJob(input: { mailTemplateId: "t1", audience: { base: allUsers } }) { id } }',
      ...(confirm !== undefined && { confirm }),
    });

  it('sends nothing until the call carries the number of mails the person said yes to', async () => {
    const { access_token } = await connect(instance, {
      scope: 'mcp:read mcp:write mcp:dangerous',
    });
    const refused = await send(access_token);

    expect(refused.result?.isError).toBe(true);
    expect(textOf(refused)).toMatch(
      /^Nothing was sent\. This sends 12 mails to 11 people\..*confirm: 12/
    );
    expect(sent).not.toHaveBeenCalled();

    const done = await send(access_token, 12);

    expect(textOf(done)).toContain('"createMailSendJob":{"id":"job1"}');
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('sends nothing without the number when the template id is declared as ID', async () => {
    const { access_token } = await connect(instance, {
      scope: 'mcp:read mcp:write mcp:dangerous',
    });
    sent.mockClear();

    const refused = await callTool(instance, access_token, 'graphql_mutate', {
      query:
        'mutation($t: ID!) { createMailSendJob(input: { mailTemplateId: $t, audience: { base: allUsers } }) { id } }',
      variables: { t: 't1' },
    });

    expect(textOf(refused)).toMatch(/^Nothing was sent\. This sends 12 mails/);
    expect(sent).not.toHaveBeenCalled();
  });

  it('deletes a tag in use only with the number of what loses it, also when it may only write', async () => {
    const { access_token } = await connect(instance, {
      scope: 'mcp:read mcp:write',
    });
    const remove = (confirm?: number) =>
      callTool(instance, access_token, 'graphql_mutate', {
        query: 'mutation { deleteTag(id: "g1") { id } }',
        ...(confirm !== undefined && { confirm }),
      });
    const refused = await remove();

    expect(refused.result?.isError).toBe(true);
    expect(textOf(refused)).toMatch(
      /^Nothing was changed\. Deleting the tag «Politik» takes it off 223 articles\..*confirm: 223/
    );
    expect(deleted).not.toHaveBeenCalled();

    const done = await remove(223);

    expect(textOf(done)).toContain('"deleteTag":{"id":"g1"}');
    expect(deleted).toHaveBeenCalledTimes(1);
  });

  it('deletes no tag in use when another field of the call fails on its arguments', async () => {
    const { access_token } = await connect(instance, {
      scope: 'mcp:read mcp:write',
    });
    deleted.mockClear();

    const refused = await callTool(instance, access_token, 'graphql_mutate', {
      query:
        'mutation($none: String = "g2") { deleteTag(id: "g1") { id } b: deleteTag(id: $none) { id } }',
      variables: { none: null },
    });

    expect(textOf(refused)).toMatch(/^Nothing was changed\..*confirm: 223/);
    expect(deleted).not.toHaveBeenCalled();
  });

  it('saves no rich text the editor would open empty', async () => {
    const { access_token } = await connect(instance, {
      scope: 'mcp:read mcp:write',
    });
    const create = (description: unknown) =>
      callTool(instance, access_token, 'graphql_mutate', {
        query:
          'mutation($d: RichText) { createEvent(name: "Fest", startsAt: "2027-01-01T18:00:00Z", description: $d) { id } }',
        variables: { d: description },
      });
    const refused = await create({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'link', attrs: { href: 'mailto:a@example.com' } }],
        },
      ],
    });

    expect(refused.result?.isError).toBe(true);
    expect(textOf(refused)).toMatch(
      /^Nothing was changed: the editor would open the whole text empty\. createEvent description\.content\[0\]\.content\[0\]: «link» is a mark/
    );
    expect(created).not.toHaveBeenCalled();

    const done = await create({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Fest im Hof' }],
        },
      ],
    });

    expect(textOf(done)).toContain('"createEvent":{"id":"e1"}');
    expect(created).toHaveBeenCalledTimes(1);
  });

  it('offers confirm wherever it may change something', async () => {
    const inputOf = async (scope: string) => {
      const { access_token } = await connect(instance, { scope });
      const { body } = await rpc(instance, access_token, 'tools/list');

      return Object.keys(
        body.result.tools.find(
          ({ name }: { name: string }) => name === 'graphql_mutate'
        ).inputSchema.properties
      );
    };

    expect(await inputOf('mcp:read mcp:write')).toEqual([
      'query',
      'variables',
      'confirm',
    ]);
    expect(await inputOf('mcp:read mcp:write mcp:dangerous')).toEqual([
      'query',
      'variables',
      'confirm',
    ]);
  });
});
