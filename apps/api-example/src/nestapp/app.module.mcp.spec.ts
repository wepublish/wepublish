import { generateKeyPairSync } from 'node:crypto';
import { createServer, type AddressInfo } from 'node:net';
import { join } from 'node:path';
import { type INestApplication } from '@nestjs/common';
import { NodeAdapter } from '@nestjs/platform-node';
import { type TestingModule, Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import {
  AuthenticationService,
  AuthSessionType,
} from '@wepublish/authentication/api';
import { McpClientService, McpOAuthService } from '@wepublish/mcp/api';
import {
  basic,
  CookieBrowser,
  memoryPrisma,
  pkce,
} from '@wepublish/mcp/api/testing';
import { PrismaService } from '@wepublish/nest-modules';
import { getBodyParsers } from '../body-parsers';
import { AppModule } from './app.module';
import { createPrismaStub } from './testing/prisma-stub';

// app.module reads these when it loads, before any hook runs
vi.hoisted(() => {
  vi.stubEnv('MCP_DISABLED', '');
  vi.stubEnv('HOST_URL', 'http://localhost:4000');
  vi.stubEnv('EDITOR_URL', 'https://editor.example');
});

const keys = generateKeyPairSync('ed25519', {
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const EDITOR_URL = 'https://editor.example';
const REDIRECT_URI =
  'https://webui.example/oauth/clients/mcp:wepublish/callback';

async function freePort() {
  const server = createServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise(resolve => server.close(resolve));

  return port;
}

/** The Prisma stub, with the tables /mcp and the session check read kept in memory. */
function prismaFor(memory: ReturnType<typeof memoryPrisma>) {
  const stub = createPrismaStub() as unknown as Record<string, unknown>;
  const withMemory = (model: string, methods: string[]) =>
    new Proxy(stub[model] as object, {
      get: (target, method) =>
        typeof method === 'string' && methods.includes(method) ?
          (memory as unknown as Record<string, Record<string, unknown>>)[model][
            method
          ]
        : (target as Record<string | symbol, unknown>)[method],
    });

  return new Proxy(stub, {
    get: (target, property) => {
      if (property === 'mcpOAuthArtifact' || property === 'mcpClient') {
        return memory[property];
      }

      if (property === 'user') {
        return withMemory('user', ['findUnique']);
      }

      if (property === 'userRole') {
        return withMemory('userRole', ['findMany']);
      }

      return target[property as string];
    },
  }) as unknown as PrismaService;
}

describe('AppModule with /mcp, as it is by default', () => {
  let module: TestingModule | undefined;
  let app: INestApplication | undefined;
  let host: string;
  let client: { clientId: string; secret: string };
  const memory = memoryPrisma();

  beforeAll(async () => {
    const port = await freePort();
    host = `http://127.0.0.1:${port}`;

    Object.entries({
      NODE_ENV: 'production',
      CONFIG_FILE_PATH: join(__dirname, '..', 'default.yaml'),
      HOST_URL: host,
      EDITOR_URL,
      WEBSITE_URL: 'http://localhost:3000',
      MEDIA_SERVER_URL: 'http://localhost:4100',
      JWT_PRIVATE_KEY: keys.privateKey,
      JWT_PUBLIC_KEY: keys.publicKey,
      REDIS_URL: '',
      APP_SECRET_KEY: 'a-test-secret-of-sufficient-length',
    }).forEach(([name, value]) => vi.stubEnv(name, value));

    await memory.userRole.create({
      data: {
        id: 'mcp-editor',
        permissionIDs: ['CAN_LOGIN_EDITOR', 'CAN_GET_USERS'],
      },
    });
    await memory.userRole.create({
      data: { id: 'mcp-login', permissionIDs: ['CAN_LOGIN_EDITOR'] },
    });

    for (const [id, roleIDs] of [
      ['ada', ['mcp-editor']],
      ['bob', ['mcp-login']],
    ] as const) {
      await memory.user.create({
        data: {
          id,
          email: `${id}@example.com`,
          name: id,
          active: true,
          roleIDs,
          password: `$argon2id$v=19$${id}`,
          totpSecret: null,
          totpEnabled: true,
          createdAt: new Date(),
          modifiedAt: new Date(),
          emailVerifiedAt: new Date(),
          properties: [],
        },
      });
    }

    module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaFor(memory))
      .compile();

    app = module.createNestApplication(new NodeAdapter(), {
      bodyParser: false,
    });
    app.use(...getBodyParsers());
    await app.listen(port, '127.0.0.1');

    const created = await new McpClientService(
      memory as unknown as PrismaClient
    ).create(
      {
        name: 'Open WebUI',
        redirectUri: REDIRECT_URI,
        maxAccess: 'write',
        enforcePrivacyMode: false,
      },
      'ada'
    );
    client = { clientId: created.client.clientId, secret: created.secret };
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await module?.close();
    vi.unstubAllEnvs();
  });

  async function connect(userId: string) {
    const oauth = app!.get(McpOAuthService);
    const browser = new CookieBrowser();
    const { verifier, challenge } = pkce();
    let res = await browser.go(
      `${host}/oauth/auth?${new URLSearchParams({
        client_id: client.clientId,
        response_type: 'code',
        redirect_uri: REDIRECT_URI,
        scope: 'mcp:read',
        resource: `${host}/mcp`,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        state: 's',
      })}`
    );
    let code: string | null = null;

    for (let hop = 0; hop < 8 && !code; hop++) {
      const url = new URL(res.headers.get('location') ?? '', host);

      if (url.href.startsWith(`${EDITOR_URL}/login/mcp/`)) {
        res = await browser.go(
          await oauth.approve(
            decodeURIComponent(url.pathname.split('/').pop()!),
            {
              type: AuthSessionType.User,
              user: { id: userId },
              createdAt: new Date(),
              roles: [],
              restricted: false,
            } as never,
            ['mcp:read'],
            false
          )
        );
      } else if (url.href.startsWith(REDIRECT_URI)) {
        code = url.searchParams.get('code');
      } else {
        res = await browser.go(url.href);
      }
    }

    const tokens = await fetch(`${host}/oauth/token`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        authorization: basic(client.clientId, client.secret),
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: code ?? '',
        code_verifier: verifier,
        redirect_uri: REDIRECT_URI,
      }),
    }).then(r => r.json());

    return tokens.access_token as string;
  }

  async function query(accessToken: string, source: string) {
    const res = await fetch(`${host}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'graphql_query', arguments: { query: source } },
      }),
    });
    const text = await res.text();
    const json =
      res.headers.get('content-type')?.includes('text/event-stream') ?
        text
          .split('\n')
          .filter(line => line.startsWith('data:'))
          .map(line => line.slice(5))
          .pop()
      : text;

    return JSON.parse(JSON.parse(json ?? '{}').result.content[0].text);
  }

  it('answers /mcp without a token with 401 and the metadata URL', async () => {
    const res = await fetch(`${host}/mcp`, { method: 'POST' });

    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain(
      `resource_metadata="${host}/.well-known/oauth-protected-resource/mcp"`
    );
  });

  it('serves the OAuth metadata beside the session JWT discovery document', async () => {
    const oauth = await fetch(
      `${host}/.well-known/oauth-authorization-server/oauth`
    ).then(r => r.json());
    const sessions = await fetch(`${host}/.well-known/openid-configuration`);

    expect(oauth).toMatchObject({ issuer: `${host}/oauth` });
    expect(sessions.status).toBe(200);
    await expect(sessions.json()).resolves.not.toMatchObject({
      issuer: `${host}/oauth`,
    });
  });

  it('runs a query through the real guards as the user who connected', async () => {
    const token = await connect('ada');

    await expect(query(token, '{ me { id email } }')).resolves.toEqual({
      data: { me: { id: 'ada', email: 'ada@example.com' } },
    });
  });

  it('asks to come back later, not to sign in again, while the database is away', async () => {
    const token = await connect('ada');
    const down = vi
      .spyOn(memory.mcpOAuthArtifact, 'findUnique')
      .mockRejectedValue(new Error('connection refused'));
    const sessions = vi
      .spyOn(app!.get(AuthenticationService), 'getUserSession')
      .mockRejectedValue(new Error('connection refused'));

    try {
      const res = await fetch(`${host}/mcp`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
      });

      expect(res.status).toBe(503);
      expect(sessions).not.toHaveBeenCalled();
    } finally {
      down.mockRestore();
      sessions.mockRestore();
    }
  });

  it('applies the real permission checks: CanGetUsers sees users, a user without it does not', async () => {
    const ada = await connect('ada');
    const bob = await connect('bob');
    const users = '{ users(take: 1) { totalCount } }';

    await expect(query(ada, users)).resolves.toEqual({
      data: { users: { totalCount: 0 } },
    });
    await expect(query(bob, users)).resolves.toMatchObject({
      data: null,
      errors: [
        {
          path: ['users'],
          message: expect.stringMatching(/forbidden|permission/i),
        },
      ],
    });
  });
});
