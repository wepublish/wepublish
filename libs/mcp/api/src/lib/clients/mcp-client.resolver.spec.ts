import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  GraphQLSchemaBuilderModule,
  GraphQLSchemaFactory,
} from '@nestjs/graphql';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { McpAccess } from '@prisma/client';
import {
  AUDIT_LOG_METADATA_KEY,
  AuditLogInterceptor,
} from '@wepublish/audit-log/api';
import { ImpersonatingError } from '@wepublish/authentication/api';
import { MCP_SIGN_IN_AGAIN } from '@wepublish/permissions';
import { PERMISSIONS_METADATA_KEY } from '@wepublish/permissions/api';
import { firstValueFrom, of } from 'rxjs';
import { McpClientResolver } from './mcp-client.resolver';
import { InvalidRedirectUriError } from './mcp-client.service';

const session = {
  type: 'user',
  id: 'editor-session',
  user: { id: 'ada' },
  roles: [],
} as never;

const config = {
  hostURL: 'https://api.example',
  issuer: 'https://api.example/oauth',
  resource: 'https://api.example/mcp',
  writeEnabled: false,
} as never;

const resolver = ({
  service = {},
  connections = {},
  oauth,
}: {
  service?: Record<string, unknown>;
  connections?: Record<string, unknown>;
  oauth?: Record<string, unknown>;
} = {}) =>
  new McpClientResolver(
    service as never,
    connections as never,
    oauth as never,
    oauth ? config : undefined
  );

const permissionsOf = (method: keyof McpClientResolver) =>
  (
    Reflect.getMetadata(
      PERMISSIONS_METADATA_KEY,
      McpClientResolver.prototype[method]
    ) ?? []
  ).map((permission: { id: string }) => permission.id);

describe('McpClientResolver', () => {
  it('lets only client admins list, create and revoke clients', () => {
    for (const method of [
      'mcpClients',
      'createMcpClient',
      'revokeMcpClient',
      'updateMcpClient',
      'pauseMcpClient',
      'resumeMcpClient',
      'pauseAllMcpClients',
      'resumeAllMcpClients',
      'mcpServerInfo',
      'mcpConnections',
    ] as const) {
      expect(permissionsOf(method)).toEqual(['CAN_MANAGE_MCP_CLIENTS']);
    }
  });

  it('lets any editor user see and approve a connection request', () => {
    for (const method of [
      'mcpAuthorizationRequest',
      'approveMcpAuthorization',
      'myMcpConnections',
      'endMcpConnection',
      'mcpEnabled',
    ] as const) {
      expect(permissionsOf(method)).toEqual(['CAN_LOGIN_EDITOR']);
    }
  });

  it('has the privacy mode on for whoever does not mention it', async () => {
    const module = await Test.createTestingModule({
      imports: [GraphQLSchemaBuilderModule],
    }).compile();
    const schema = await module
      .get(GraphQLSchemaFactory)
      .create([McpClientResolver]);
    const defaultOf = (mutation: string, argument: string) =>
      schema
        .getMutationType()
        ?.getFields()
        [mutation].args.find(({ name }) => name === argument)?.defaultValue;

    expect(defaultOf('createMcpClient', 'enforcePrivacyMode')).toBe(true);
    expect(defaultOf('approveMcpAuthorization', 'privacyMode')).toBe(true);
  });

  it('creates a client and hands out its secret once', async () => {
    const create = vi.fn(async () => ({
      client: { id: 'c1', clientId: 'mcp_x' },
      secret: 'the-secret',
    }));

    await expect(
      resolver({ service: { create } }).createMcpClient(
        'Open WebUI',
        'https://webui.example/cb',
        McpAccess.write,
        false,
        session
      )
    ).resolves.toEqual({
      id: 'c1',
      client: { id: 'c1', clientId: 'mcp_x' },
      clientSecret: 'the-secret',
    });
    expect(create).toHaveBeenCalledWith(
      {
        name: 'Open WebUI',
        redirectUri: 'https://webui.example/cb',
        maxAccess: 'write',
        enforcePrivacyMode: false,
      },
      'ada'
    );
  });

  it('refuses to create a client while impersonating', async () => {
    const create = vi.fn();

    await expect(
      resolver({ service: { create } }).createMcpClient(
        'x',
        'https://a.example/cb',
        McpAccess.write,
        true,
        {
          ...(session as object),
          impersonatedBy: 'admin@example.com',
        } as never
      )
    ).rejects.toBeInstanceOf(ImpersonatingError);
    expect(create).not.toHaveBeenCalled();
  });

  it('refuses to change a client while impersonating', async () => {
    const update = vi.fn(async () => ({ id: 'c1' }));
    const clients = resolver({ service: { update } });

    await expect(
      (async () =>
        clients.updateMcpClient('c1', false, {
          ...(session as object),
          impersonatedBy: 'admin@example.com',
        } as never))()
    ).rejects.toBeInstanceOf(ImpersonatingError);
    expect(update).not.toHaveBeenCalled();

    await clients.updateMcpClient('c1', false, session);
    expect(update).toHaveBeenCalledWith('c1', { enforcePrivacyMode: false });
  });

  it('refuses to revoke a client while impersonating', async () => {
    const revoke = vi.fn(async () => ({ id: 'c1' }));

    await expect(
      (async () =>
        resolver({ service: { revoke } }).revokeMcpClient('c1', {
          ...(session as object),
          impersonatedBy: 'admin@example.com',
        } as never))()
    ).rejects.toBeInstanceOf(ImpersonatingError);
    expect(revoke).not.toHaveBeenCalled();

    await resolver({ service: { revoke } }).revokeMcpClient('c1', session);
    expect(revoke).toHaveBeenCalledWith('c1');
  });

  it('pauses, resumes, pauses all and resumes all clients, but not while impersonating', async () => {
    const pause = vi.fn(async () => ({ id: 'c1' }));
    const resume = vi.fn(async () => ({ id: 'c1' }));
    const pauseAll = vi.fn(async () => 3);
    const resumeAll = vi.fn(async () => 2);
    const clients = resolver({
      service: { pause, resume, pauseAll, resumeAll },
    });
    const impersonating = {
      ...(session as object),
      impersonatedBy: 'admin@example.com',
    } as never;

    for (const call of [
      () => clients.pauseMcpClient('c1', impersonating),
      () => clients.resumeMcpClient('c1', impersonating),
      () => clients.pauseAllMcpClients(impersonating),
      () => clients.resumeAllMcpClients(impersonating),
    ]) {
      await expect((async () => call())()).rejects.toBeInstanceOf(
        ImpersonatingError
      );
    }
    expect(pause).not.toHaveBeenCalled();
    expect(resume).not.toHaveBeenCalled();
    expect(pauseAll).not.toHaveBeenCalled();
    expect(resumeAll).not.toHaveBeenCalled();

    await clients.pauseMcpClient('c1', session);
    await clients.resumeMcpClient('c1', session);
    await expect(clients.pauseAllMcpClients(session)).resolves.toBe(3);
    await expect(clients.resumeAllMcpClients(session)).resolves.toBe(2);
    expect(pause).toHaveBeenCalledWith('c1');
    expect(resume).toHaveBeenCalledWith('c1');
  });

  it.each([
    ['revokeMcpClient', { id: 'c1' }, 'delete', 'c1'],
    ['pauseMcpClient', { id: 'c1' }, 'update', 'c1'],
    ['resumeMcpClient', { id: 'c1' }, 'update', 'c1'],
    ['pauseAllMcpClients', {}, 'update', null],
    ['resumeAllMcpClients', {}, 'update', null],
  ] as const)(
    'records %s in the audit log, with the client it changed',
    async (mutation, args, action, recordId) => {
      const record = vi.fn();
      const interceptor = new AuditLogInterceptor(new Reflector(), {
        record,
      } as never);
      const context = {
        getType: () => 'graphql',
        getHandler: () => McpClientResolver.prototype[mutation],
        getClass: () => McpClientResolver,
        getArgs: () => [
          undefined,
          args,
          { req: { user: session } },
          { operation: { operation: 'mutation' }, fieldName: mutation },
        ],
      } as never;

      await firstValueFrom(
        interceptor.intercept(context, {
          handle: () => of(recordId ? { id: recordId } : 2),
        })
      );

      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          mutation,
          action,
          entity: 'McpClient',
          recordId,
          userId: 'ada',
          success: true,
        }),
        []
      );
    }
  );

  it('answers a bad redirect URI as a bad request', async () => {
    const create = vi.fn(async () => {
      throw new InvalidRedirectUriError('must use https');
    });

    await expect(
      resolver({ service: { create } }).createMcpClient(
        'x',
        'http://a.example/cb',
        McpAccess.write,
        false,
        session
      )
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates a client for an API key in the name of its creator', async () => {
    const create = vi
      .fn()
      .mockResolvedValue({ client: { id: 'c1' }, secret: 'the-secret' });

    await resolver({ service: { create } }).createMcpClient(
      'x',
      'https://a.example/cb',
      McpAccess.read,
      true,
      { type: 'apiToken', id: 'key-1', createdBy: { id: 'ada' } } as never
    );

    expect(create).toHaveBeenCalledWith(expect.anything(), 'ada');
  });

  it('refuses a client without a name, which could never connect', async () => {
    const create = vi.fn();

    await expect(
      resolver({ service: { create } }).createMcpClient(
        '  ',
        'https://a.example/cb',
        McpAccess.read,
        true,
        session
      )
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });

  it('says whether /mcp runs on this instance and where', () => {
    vi.stubEnv('HOST_URL', 'https://api.example');
    vi.stubEnv('EDITOR_URL', '');

    expect(resolver().mcpServerInfo()).toEqual({
      enabled: false,
      disabledBy: 'EDITOR_URL',
      writeEnabled: false,
      scopes: [],
    });
    vi.unstubAllEnvs();
    expect(resolver({ oauth: {} }).mcpServerInfo()).toEqual({
      enabled: true,
      writeEnabled: false,
      mcpUrl: 'https://api.example/mcp',
      issuer: 'https://api.example/oauth',
      scopes: ['mcp:read'],
    });
  });

  it('tells every editor user whether /mcp runs, so the menu shows the connections only then', () => {
    expect(resolver().mcpEnabled()).toBe(false);
    expect(resolver({ oauth: {} }).mcpEnabled()).toBe(true);
  });

  it('has no request to show and refuses approval while /mcp is off', async () => {
    await expect(
      resolver().mcpAuthorizationRequest('uid-1')
    ).resolves.toBeNull();
    await expect(
      resolver().approveMcpAuthorization('uid-1', ['mcp:read'], true, session)
    ).rejects.toThrow(/not switched on/);
  });

  it('sends whoever signed in more than 10 minutes ago to sign in again before showing a request', async () => {
    const authorizationRequest = vi.fn(async () => ({ id: 'uid-1' }));
    const ask = (minutesAgo: number) =>
      resolver({ oauth: { authorizationRequest } }).mcpAuthorizationRequest(
        'uid-1',
        {
          ...(session as object),
          origin: 'password',
          createdAt: new Date(Date.now() - minutesAgo * 60_000),
        } as never
      );

    await expect(ask(11)).rejects.toThrow(MCP_SIGN_IN_AGAIN);
    await expect(ask(9)).resolves.toEqual({ id: 'uid-1' });
  });

  it('goes by when the We.Publish login last asked who it is, not by when the editor session began', async () => {
    const authorizationRequest = vi.fn(async () => ({ id: 'uid-1' }));
    const ask = (minutesAgo: number) =>
      resolver({ oauth: { authorizationRequest } }).mcpAuthorizationRequest(
        'uid-1',
        {
          ...(session as object),
          origin: 'password',
          createdAt: new Date(),
          authenticatedAt: new Date(Date.now() - minutesAgo * 60_000),
        } as never
      );

    await expect(ask(30)).rejects.toThrow(MCP_SIGN_IN_AGAIN);
    await expect(ask(9)).resolves.toEqual({ id: 'uid-1' });
  });

  it('passes the approval on with the rights chosen and the editor session', async () => {
    const approve = vi.fn(
      async () => 'https://api.example/oauth/interaction/uid-1/complete?code=c'
    );

    await expect(
      resolver({ oauth: { approve } }).approveMcpAuthorization(
        'uid-1',
        ['mcp:read'],
        false,
        session
      )
    ).resolves.toEqual({
      redirectUrl:
        'https://api.example/oauth/interaction/uid-1/complete?code=c',
    });
    expect(approve).toHaveBeenCalledWith('uid-1', session, ['mcp:read'], false);
  });

  describe('connections', () => {
    const admin = {
      ...(session as object),
      roles: [{ permissionIDs: ['CAN_MANAGE_MCP_CLIENTS'] }],
    } as never;

    it('shows a person their own connections only', async () => {
      const list = vi.fn(async () => []);

      await resolver({ connections: { list } }).myMcpConnections(admin);
      expect(list).toHaveBeenCalledWith('ada');

      await resolver({ connections: { list } }).mcpConnections();
      expect(list).toHaveBeenLastCalledWith();
    });

    it('has none to show to an API key', async () => {
      const list = vi.fn(async () => []);

      await expect(
        resolver({ connections: { list } }).myMcpConnections({
          type: 'token',
          roles: [],
        } as never)
      ).resolves.toEqual([]);
      expect(list).not.toHaveBeenCalled();
    });

    it('lets a person end their own connection and an administrator any', async () => {
      const end = vi.fn(async () => true);
      const instance = resolver({ connections: { end } });

      await expect(instance.endMcpConnection('g1', session)).resolves.toBe(
        true
      );
      expect(end).toHaveBeenLastCalledWith('g1', 'ada');

      await instance.endMcpConnection('g1', admin);
      expect(end).toHaveBeenLastCalledWith('g1', undefined);
    });

    it('does not let an API key without the permission end any connection', async () => {
      const end = vi.fn(async () => true);

      await expect(
        resolver({ connections: { end } }).endMcpConnection('g1', {
          type: 'token',
          roles: [],
        } as never)
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(end).not.toHaveBeenCalled();
    });

    it('fails when there is nothing to end, so the audit log does not claim it was', async () => {
      const instance = resolver({ connections: { end: async () => false } });

      for (const who of [session, admin]) {
        await expect(
          instance.endMcpConnection('g1', who)
        ).rejects.toBeInstanceOf(NotFoundException);
      }
    });

    it('names the connection that ended in the audit log', () => {
      expect(
        Reflect.getMetadata(
          AUDIT_LOG_METADATA_KEY,
          McpClientResolver.prototype.endMcpConnection
        )
      ).toEqual({ entity: 'McpConnection', action: 'delete' });
    });

    it('refuses to end a connection while impersonating', async () => {
      const end = vi.fn();

      await expect(
        resolver({ connections: { end } }).endMcpConnection('g1', {
          ...(session as object),
          impersonatedBy: 'admin@example.com',
        } as never)
      ).rejects.toBeInstanceOf(ImpersonatingError);
      expect(end).not.toHaveBeenCalled();
    });
  });
});
