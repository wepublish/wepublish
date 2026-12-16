import { BadRequestException } from '@nestjs/common';
import { McpAccess } from '@prisma/client';
import { ImpersonatingError } from '@wepublish/authentication/api';
import { PERMISSIONS_METADATA_KEY } from '@wepublish/permissions/api';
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
  oauth,
}: {
  service?: Record<string, unknown>;
  oauth?: Record<string, unknown>;
} = {}) =>
  new McpClientResolver(
    service as never,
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
      'mcpServerInfo',
    ] as const) {
      expect(permissionsOf(method)).toEqual(['CAN_MANAGE_MCP_CLIENTS']);
    }
  });

  it('lets any editor user see and approve a connection request', () => {
    for (const method of [
      'mcpAuthorizationRequest',
      'approveMcpAuthorization',
    ] as const) {
      expect(permissionsOf(method)).toEqual(['CAN_LOGIN_EDITOR']);
    }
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
        session
      )
    ).resolves.toEqual({
      client: { id: 'c1', clientId: 'mcp_x' },
      clientSecret: 'the-secret',
    });
    expect(create).toHaveBeenCalledWith(
      {
        name: 'Open WebUI',
        redirectUri: 'https://webui.example/cb',
        maxAccess: 'write',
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
        {
          ...(session as object),
          impersonatedBy: 'admin@example.com',
        } as never
      )
    ).rejects.toBeInstanceOf(ImpersonatingError);
    expect(create).not.toHaveBeenCalled();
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

  it('answers a bad redirect URI as a bad request', async () => {
    const create = vi.fn(async () => {
      throw new InvalidRedirectUriError('must use https');
    });

    await expect(
      resolver({ service: { create } }).createMcpClient(
        'x',
        'http://a.example/cb',
        McpAccess.write,
        session
      )
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('says whether /mcp runs on this instance and where', () => {
    expect(resolver().mcpServerInfo()).toEqual({
      enabled: false,
      writeEnabled: false,
      scopes: [],
    });
    expect(resolver({ oauth: {} }).mcpServerInfo()).toEqual({
      enabled: true,
      writeEnabled: false,
      mcpUrl: 'https://api.example/mcp',
      issuer: 'https://api.example/oauth',
      scopes: ['mcp:read'],
    });
  });

  it('has no request to show and refuses approval while /mcp is off', async () => {
    await expect(
      resolver().mcpAuthorizationRequest('uid-1')
    ).resolves.toBeNull();
    await expect(
      resolver().approveMcpAuthorization('uid-1', ['mcp:read'], session)
    ).rejects.toThrow(/not switched on/);
  });

  it('passes the approval on with the rights chosen and the editor session', async () => {
    const approve = vi.fn(
      async () => 'https://api.example/oauth/interaction/uid-1/complete?code=c'
    );

    await expect(
      resolver({ oauth: { approve } }).approveMcpAuthorization(
        'uid-1',
        ['mcp:read'],
        session
      )
    ).resolves.toEqual({
      redirectUrl:
        'https://api.example/oauth/interaction/uid-1/complete?code=c',
    });
    expect(approve).toHaveBeenCalledWith('uid-1', session, ['mcp:read']);
  });
});
