import { McpAccess } from '@prisma/client';
import { memoryPrisma } from '../testing/memory-prisma';
import {
  InvalidRedirectUriError,
  McpClientService,
  verifyClientSecret,
} from './mcp-client.service';

const setup = () => {
  const prisma = memoryPrisma();
  return { prisma, service: new McpClientService(prisma as never) };
};

describe('McpClientService.create', () => {
  it('shows the secret once and keeps only its argon2id hash', async () => {
    const { prisma, service } = setup();

    const { client, secret } = await service.create(
      {
        name: 'We.Assist',
        redirectUri: 'https://ai.example.com/oauth/cb',
        maxAccess: McpAccess.dangerous,
      },
      'admin-1'
    );

    expect(client.clientId).toMatch(/^mcp_[\w-]{16,}$/);
    expect(secret.length).toBeGreaterThanOrEqual(43);

    const [row] = prisma.mcpClient.rows;
    expect(row).toMatchObject({
      name: 'We.Assist',
      redirectUri: 'https://ai.example.com/oauth/cb',
      maxAccess: 'dangerous',
      createdById: 'admin-1',
    });
    expect(row['secretHash']).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(row)).not.toContain(secret);
    await expect(
      verifyClientSecret(row['secretHash'] as string, secret)
    ).resolves.toBe(true);
    await expect(
      verifyClientSecret(row['secretHash'] as string, `${secret}x`)
    ).resolves.toBe(false);
  });

  it('gives every client its own id and secret', async () => {
    const { service } = setup();
    const input = {
      name: 'A',
      redirectUri: 'https://ai.example.com/cb',
      maxAccess: McpAccess.read,
    };

    const [a, b] = await Promise.all([
      service.create(input, 'admin-1'),
      service.create(input, 'admin-1'),
    ]);

    expect(a.client.clientId).not.toBe(b.client.clientId);
    expect(a.secret).not.toBe(b.secret);
  });

  it.each([
    'not a url',
    'https://ai.example.com/cb#fragment',
    'https://*.example.com/cb',
    'http://ai.example.com/cb',
    'javascript:alert(1)',
  ])('refuses the redirect uri %s', async redirectUri => {
    const { service } = setup();

    await expect(
      service.create(
        { name: 'X', redirectUri, maxAccess: McpAccess.read },
        'admin-1'
      )
    ).rejects.toThrow(InvalidRedirectUriError);
  });

  it.each(['http://localhost:8080/cb', 'http://127.0.0.1:3000/oauth/cb'])(
    'allows plain http on this machine for development: %s',
    async redirectUri => {
      const { service } = setup();

      await expect(
        service.create(
          { name: 'X', redirectUri, maxAccess: McpAccess.read },
          'admin-1'
        )
      ).resolves.toBeDefined();
    }
  );
});

describe('McpClientService.revoke', () => {
  it('marks the client revoked and drops its grants and tokens at once', async () => {
    const { prisma, service } = setup();
    const { client } = await service.create(
      {
        name: 'A',
        redirectUri: 'https://ai.example.com/cb',
        maxAccess: McpAccess.read,
      },
      'admin-1'
    );
    await prisma.mcpOAuthArtifact.create({
      data: { model: 'AccessToken', idHash: 'h1', clientId: client.clientId },
    });
    await prisma.mcpOAuthArtifact.create({
      data: { model: 'AccessToken', idHash: 'h2', clientId: 'other' },
    });

    const revoked = await service.revoke(client.id);

    expect(revoked.revokedAt).toBeInstanceOf(Date);
    expect(prisma.mcpOAuthArtifact.rows.map(row => row['idHash'])).toEqual([
      'h2',
    ]);
  });

  it('keeps the first revocation date when revoked again', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-15T10:00:00Z') });

    try {
      const { prisma, service } = setup();
      const client = await prisma.mcpClient.create({
        data: { clientId: 'mcp_a', name: 'A' },
      });

      await service.revoke(client['id'] as string);
      vi.setSystemTime(new Date('2026-12-16T10:00:00Z'));
      const again = await service.revoke(client['id'] as string);

      expect(again.revokedAt).toEqual(new Date('2026-12-15T10:00:00Z'));
    } finally {
      vi.useRealTimers();
    }
  });

  it('fails for a client that does not exist', async () => {
    await expect(setup().service.revoke('nope')).rejects.toThrow();
  });
});
