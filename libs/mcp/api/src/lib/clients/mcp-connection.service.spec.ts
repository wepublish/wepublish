import { memoryPrisma } from '../testing/memory-prisma';
import { McpConnectionService } from './mcp-connection.service';

const RESOURCE = 'https://api.example/mcp';
const inAnHour = () => new Date(Date.now() + 3600_000);

const setup = async ({
  running = () => true,
}: { running?: (idHash: string) => boolean } = {}) => {
  const prisma = memoryPrisma();

  for (const [id, name] of [
    ['ada', 'Lovelace'],
    ['bob', 'Baker'],
  ]) {
    await prisma.user.create({
      data: { id, firstName: null, name, email: `${id}@example.com` },
    });
  }

  for (const [clientId, name] of [
    ['mcp_a', 'Open WebUI'],
    ['mcp_b', 'Claude'],
  ]) {
    await prisma.mcpClient.create({ data: { clientId, name } });
  }

  const grant = (
    idHash: string,
    accountId: string,
    clientId: string,
    scope: string,
    data: Record<string, unknown> = {}
  ) =>
    prisma.mcpOAuthArtifact.create({
      data: {
        model: 'Grant',
        idHash,
        accountId,
        clientId,
        payload: { resources: { [RESOURCE]: scope } },
        stamp: 'stamp',
        createdAt: new Date('2026-12-01T10:00:00Z'),
        expiresAt: inAnHour(),
        ...data,
      },
    });

  await grant('g1', 'ada', 'mcp_a', 'mcp:read mcp:write');
  await grant('g2', 'bob', 'mcp_a', 'mcp:read');
  await grant('g3', 'ada', 'mcp_b', 'mcp:read mcp:write mcp:dangerous', {
    createdAt: new Date('2026-12-02T10:00:00Z'),
  });

  for (const [idHash, accountId, clientId, createdAt] of [
    ['r1', 'ada', 'mcp_a', '2026-12-03T10:00:00Z'],
    ['r2', 'ada', 'mcp_a', '2026-12-04T10:00:00Z'],
    ['r3', 'bob', 'mcp_a', '2026-12-01T10:00:00Z'],
    ['r4', 'ada', 'mcp_b', '2026-12-02T10:00:00Z'],
  ]) {
    await prisma.mcpOAuthArtifact.create({
      data: {
        model: 'RefreshToken',
        idHash,
        accountId,
        clientId,
        createdAt: new Date(createdAt),
        expiresAt: inAnHour(),
      },
    });
  }

  return {
    prisma,
    grant,
    connections: new McpConnectionService(
      prisma as never,
      {
        running: async (grants: { idHash: string }[]) =>
          grants.map(({ idHash }) => running(idHash)),
      } as never
    ),
  };
};

describe('McpConnectionService', () => {
  it('lists what is connected, newest first, with person, level and last use', async () => {
    const { connections } = await setup();

    await expect(connections.list()).resolves.toMatchObject([
      { id: 'g3', clientName: 'Claude', access: 'dangerous' },
      {
        id: 'g1',
        clientId: 'mcp_a',
        clientName: 'Open WebUI',
        access: 'write',
        userName: 'Lovelace',
        userEmail: 'ada@example.com',
        createdAt: new Date('2026-12-01T10:00:00Z'),
        lastUsedAt: new Date('2026-12-04T10:00:00Z'),
      },
      {
        id: 'g2',
        access: 'read',
        userEmail: 'bob@example.com',
        lastUsedAt: new Date('2026-12-01T10:00:00Z'),
      },
    ]);
  });

  it('lists only the connections of one person', async () => {
    const { connections } = await setup();

    expect((await connections.list('ada')).map(({ id }) => id)).toEqual([
      'g3',
      'g1',
    ]);
  });

  it('leaves out connections that expired or no longer work', async () => {
    const { connections, grant } = await setup({
      running: idHash => idHash !== 'g3',
    });
    await grant('old', 'ada', 'mcp_a', 'mcp:read', {
      expiresAt: new Date(Date.now() - 1000),
    });

    expect((await connections.list('ada')).map(({ id }) => id)).toEqual(['g1']);
  });

  it('leaves out an application that never got a token, such as one with a wrong secret', async () => {
    const { connections, prisma } = await setup();
    await prisma.mcpOAuthArtifact.deleteMany({
      where: { model: 'RefreshToken', clientId: 'mcp_b' },
    });

    expect((await connections.list('ada')).map(({ id }) => id)).toEqual(['g1']);
  });

  it('says since when an admin has paused the client of a connection', async () => {
    const { connections, prisma } = await setup();
    const paused = new Date('2026-12-17T10:00:00Z');
    prisma.mcpClient.rows[0]['pausedAt'] = paused;

    expect(
      (await connections.list('ada')).map(({ id, clientPausedAt }) => [
        id,
        clientPausedAt,
      ])
    ).toEqual([
      ['g3', null],
      ['g1', paused],
    ]);
  });

  it('works while /mcp is switched off', async () => {
    const { prisma } = await setup();

    await expect(
      new McpConnectionService(prisma as never).list('bob')
    ).resolves.toMatchObject([{ id: 'g2' }]);
  });

  it('ends a connection with all its tokens and leaves the others alone', async () => {
    const { connections, prisma } = await setup();

    await expect(connections.end('g1', 'ada')).resolves.toBe(true);

    expect(prisma.mcpOAuthArtifact.rows.map(row => row['idHash'])).toEqual([
      'g2',
      'g3',
      'r3',
      'r4',
    ]);
  });

  it("does not end somebody else's connection", async () => {
    const { connections, prisma } = await setup();

    await expect(connections.end('g2', 'ada')).resolves.toBe(false);
    expect(prisma.mcpOAuthArtifact.rows).toHaveLength(7);
  });

  it('lets an administrator end any connection', async () => {
    const { connections, prisma } = await setup();

    await expect(connections.end('g2')).resolves.toBe(true);
    expect(prisma.mcpOAuthArtifact.rows).toHaveLength(5);
  });

  it('takes only the id of a connection, not of a token', async () => {
    const { connections, prisma } = await setup();

    await expect(connections.end('r1')).resolves.toBe(false);
    await expect(connections.end('nope')).resolves.toBe(false);
    expect(prisma.mcpOAuthArtifact.rows).toHaveLength(7);
  });

  it.each([
    { client: true, person: false, shown: true },
    { client: true, person: true, shown: true },
    { client: false, person: true, shown: true },
    { client: false, person: null, shown: true },
    { client: false, person: false, shown: false },
  ])(
    'shows the privacy mode that counts: client $client, person $person',
    async ({ client, person, shown }) => {
      const { prisma, connections } = await setup();
      prisma.mcpClient.rows[0]['enforcePrivacyMode'] = client;
      prisma.mcpOAuthArtifact.rows[0]['privacyMode'] = person;

      expect(
        (await connections.list()).find(({ id }) => id === 'g1')
      ).toMatchObject({ privacyMode: shown });
    }
  );
});
