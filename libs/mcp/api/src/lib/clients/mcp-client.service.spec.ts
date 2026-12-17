import { NotFoundException } from '@nestjs/common';
import { McpAccess } from '@prisma/client';
import { hash } from '@node-rs/argon2';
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
  it('still accepts a secret that was stored as an argon2id hash', async () => {
    const secretHash = await hash('old-secret');

    await expect(verifyClientSecret(secretHash, 'old-secret')).resolves.toBe(
      true
    );
    await expect(verifyClientSecret(secretHash, 'other')).resolves.toBe(false);
  });

  it('shows the secret once and keeps only its hash', async () => {
    const { prisma, service } = setup();

    const { client, secret } = await service.create(
      {
        name: 'We.Assist',
        redirectUri: 'https://ai.example.com/oauth/cb',
        maxAccess: McpAccess.dangerous,
        enforcePrivacyMode: false,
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
      enforcePrivacyMode: false,
      createdById: 'admin-1',
    });
    expect(row['secretHash']).toMatch(/^sha256:[\w-]{43}$/);
    expect(JSON.stringify(row)).not.toContain(secret);
    await expect(
      verifyClientSecret(row['secretHash'] as string, secret)
    ).resolves.toBe(true);
    await expect(
      verifyClientSecret(row['secretHash'] as string, `${secret}x`)
    ).resolves.toBe(false);
  });

  it.each([true, false])(
    'stores whether the client enforces the privacy mode: %s',
    async enforcePrivacyMode => {
      const { prisma, service } = setup();

      await service.create(
        {
          name: 'A',
          redirectUri: 'https://ai.example.com/cb',
          maxAccess: McpAccess.read,
          enforcePrivacyMode,
        },
        'admin-1'
      );

      expect(prisma.mcpClient.rows).toEqual([
        expect.objectContaining({ enforcePrivacyMode }),
      ]);
    }
  );

  it('gives every client its own id and secret', async () => {
    const { service } = setup();
    const input = {
      name: 'A',
      redirectUri: 'https://ai.example.com/cb',
      maxAccess: McpAccess.read,
      enforcePrivacyMode: true,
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
        {
          name: 'X',
          redirectUri,
          maxAccess: McpAccess.read,
          enforcePrivacyMode: true,
        },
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
          {
            name: 'X',
            redirectUri,
            maxAccess: McpAccess.read,
            enforcePrivacyMode: true,
          },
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
        enforcePrivacyMode: true,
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

  it('changes whether the privacy mode is enforced and leaves the connections alone', async () => {
    const { prisma, service } = setup();
    const client = await prisma.mcpClient.create({
      data: { clientId: 'mcp_a', name: 'A' },
    });
    const id = client['id'] as string;
    await prisma.mcpOAuthArtifact.create({
      data: { model: 'Grant', idHash: 'g1', clientId: 'mcp_a' },
    });

    await expect(
      service.update(id, { enforcePrivacyMode: false })
    ).resolves.toMatchObject({ id, enforcePrivacyMode: false });
    expect(prisma.mcpOAuthArtifact.rows).toHaveLength(1);
  });

  it('switches the privacy mode of running connections on when it is enforced, so lifting it later does not open them again', async () => {
    const { prisma, service } = setup();
    const client = await prisma.mcpClient.create({
      data: { clientId: 'mcp_a', name: 'A', enforcePrivacyMode: false },
    });
    const id = client['id'] as string;

    for (const [idHash, clientId] of [
      ['g1', 'mcp_a'],
      ['g2', 'mcp_b'],
    ]) {
      await prisma.mcpOAuthArtifact.create({
        data: { model: 'Grant', idHash, clientId, privacyMode: false },
      });
    }

    await service.update(id, { enforcePrivacyMode: true });
    await service.update(id, { enforcePrivacyMode: false });

    expect(
      prisma.mcpOAuthArtifact.rows.map(({ idHash, privacyMode }) => [
        idHash,
        privacyMode,
      ])
    ).toEqual([
      ['g1', true],
      ['g2', false],
    ]);
  });

  it('does not change a client that was revoked or does not exist', async () => {
    const { prisma, service } = setup();
    const client = await prisma.mcpClient.create({
      data: { clientId: 'mcp_a', name: 'A', revokedAt: new Date() },
    });

    for (const id of [client['id'] as string, 'nope']) {
      await expect(
        service.update(id, { enforcePrivacyMode: false })
      ).rejects.toBeInstanceOf(NotFoundException);
    }

    expect(prisma.mcpClient.rows[0]).toMatchObject({
      enforcePrivacyMode: true,
    });
  });
});

describe('McpClientService.pause', () => {
  const PAUSED = new Date('2026-12-17T10:00:00Z');

  const withClients = async (...clients: Record<string, unknown>[]) => {
    const { prisma, service } = setup();
    const ids: string[] = [];

    for (const [index, data] of clients.entries()) {
      const row = await prisma.mcpClient.create({
        data: { clientId: `mcp_${index}`, name: `Client ${index}`, ...data },
      });
      ids.push(row['id'] as string);
    }

    return { prisma, service, ids };
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: PAUSED });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('pauses a client and leaves its connections, grants and tokens alone', async () => {
    const {
      prisma,
      service,
      ids: [id],
    } = await withClients({});

    for (const model of ['Grant', 'AccessToken', 'RefreshToken']) {
      await prisma.mcpOAuthArtifact.create({
        data: { model, idHash: model, clientId: 'mcp_0' },
      });
    }

    await expect(service.pause(id)).resolves.toMatchObject({
      id,
      pausedAt: PAUSED,
      revokedAt: null,
    });
    expect(prisma.mcpOAuthArtifact.rows).toHaveLength(3);
  });

  it('keeps the first date when paused again', async () => {
    const {
      service,
      ids: [id],
    } = await withClients({});

    await service.pause(id);
    vi.setSystemTime(new Date('2026-12-18T10:00:00Z'));

    await expect(service.pause(id)).resolves.toMatchObject({
      pausedAt: PAUSED,
    });
  });

  it('resumes a client with everything it had', async () => {
    const {
      prisma,
      service,
      ids: [id],
    } = await withClients({ pausedAt: PAUSED });
    await prisma.mcpOAuthArtifact.create({
      data: { model: 'Grant', idHash: 'g1', clientId: 'mcp_0' },
    });

    await expect(service.resume(id)).resolves.toMatchObject({
      id,
      pausedAt: null,
    });
    expect(prisma.mcpOAuthArtifact.rows).toHaveLength(1);
  });

  it('neither pauses nor resumes a client that was revoked or does not exist', async () => {
    const {
      prisma,
      service,
      ids: [revoked],
    } = await withClients({ revokedAt: PAUSED });

    for (const id of [revoked, 'nope']) {
      await expect(service.pause(id)).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.resume(id)).rejects.toBeInstanceOf(
        NotFoundException
      );
    }

    expect(prisma.mcpClient.rows[0]).toMatchObject({ pausedAt: null });
  });

  it('pauses every active client at once and says how many it paused', async () => {
    const earlier = new Date('2026-12-01T10:00:00Z');
    const { prisma, service } = await withClients(
      {},
      { pausedAt: earlier },
      { revokedAt: earlier },
      {}
    );

    await expect(service.pauseAll()).resolves.toBe(2);
    expect(prisma.mcpClient.rows.map(row => row['pausedAt'])).toEqual([
      PAUSED,
      earlier,
      null,
      PAUSED,
    ]);
  });

  it('resumes every paused client at once, leaves revoked ones alone and says how many it resumed', async () => {
    const earlier = new Date('2026-12-01T10:00:00Z');
    const { prisma, service } = await withClients(
      { pausedAt: earlier },
      {},
      { revokedAt: earlier, pausedAt: earlier },
      { pausedAt: PAUSED }
    );
    await prisma.mcpOAuthArtifact.create({
      data: { model: 'Grant', idHash: 'g1', clientId: 'mcp_0' },
    });

    await expect(service.resumeAll()).resolves.toBe(2);
    expect(prisma.mcpClient.rows.map(row => row['pausedAt'])).toEqual([
      null,
      null,
      earlier,
      null,
    ]);
    expect(prisma.mcpOAuthArtifact.rows).toHaveLength(1);
  });
});
