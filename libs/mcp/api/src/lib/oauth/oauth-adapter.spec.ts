import { memoryPrisma } from '../testing/memory-prisma';
import { createOAuthAdapter, sha256 } from './oauth-adapter';

const setup = () => {
  const prisma = memoryPrisma();
  const Adapter = createOAuthAdapter(prisma as never, row => ({
    client_id: row.clientId,
    client_secret: row.secretHash,
    redirect_uris: [row.redirectUri],
  }));

  return { prisma, Adapter };
};

const token = 'raw-token-value-that-must-never-be-stored';

describe('createOAuthAdapter', () => {
  it('keys rows by the hash of the id and never stores the id itself', async () => {
    const { prisma, Adapter } = setup();

    await new Adapter('AccessToken').upsert(
      token,
      {
        jti: token,
        grantId: 'g1',
        accountId: 'u1',
        clientId: 'c1',
        kind: 'AccessToken',
      },
      60
    );

    const [row] = prisma.mcpOAuthArtifact.rows;

    expect(row).toMatchObject({
      model: 'AccessToken',
      idHash: sha256(token),
      grantId: 'g1',
      accountId: 'u1',
      clientId: 'c1',
    });
    expect(JSON.stringify(prisma.mcpOAuthArtifact.rows)).not.toContain(token);
  });

  it('finds a row by the id and gives the id back as jti', async () => {
    const { Adapter } = setup();
    const adapter = new Adapter('RefreshToken');

    await adapter.upsert(token, { jti: token, grantId: 'g1' }, 60);

    await expect(adapter.find(token)).resolves.toMatchObject({
      jti: token,
      grantId: 'g1',
    });
    await expect(adapter.find('other')).resolves.toBeUndefined();
    await expect(
      new Adapter('AccessToken').find(token)
    ).resolves.toBeUndefined();
  });

  it('treats an expired row as gone', async () => {
    const { Adapter } = setup();
    const adapter = new Adapter('AccessToken');

    await adapter.upsert(token, { jti: token }, -1);

    await expect(adapter.find(token)).resolves.toBeUndefined();
  });

  it('strips the browser session id from interactions', async () => {
    const { prisma, Adapter } = setup();

    await new Adapter('Interaction').upsert(
      'uid-1',
      { jti: 'uid-1', session: { cookie: 'raw-session-id', uid: 's1' } },
      60
    );

    expect(JSON.stringify(prisma.mcpOAuthArtifact.rows)).not.toContain(
      'raw-session-id'
    );
  });

  it('consumes once and refuses a second time', async () => {
    const { Adapter } = setup();
    const adapter = new Adapter('AuthorizationCode');

    await adapter.upsert('code-1', { jti: 'code-1' }, 60);
    await adapter.consume('code-1');

    await expect(adapter.find('code-1')).resolves.toMatchObject({
      consumed: expect.any(Number),
    });
    await expect(adapter.consume('code-1')).rejects.toMatchObject({
      error: 'invalid_grant',
      statusCode: 400,
    });
  });

  it('destroys a row and revokes everything of a grant', async () => {
    const { prisma, Adapter } = setup();
    const access = new Adapter('AccessToken');

    await access.upsert('a1', { jti: 'a1', grantId: 'g1' }, 60);
    await access.upsert('a2', { jti: 'a2', grantId: 'g1' }, 60);
    await access.upsert('a3', { jti: 'a3', grantId: 'g2' }, 60);
    await new Adapter('RefreshToken').upsert(
      'r1',
      { jti: 'r1', grantId: 'g1' },
      60
    );

    await access.destroy('a3');
    await access.revokeByGrantId('g1');

    expect(
      prisma.mcpOAuthArtifact.rows.map(
        row => `${row['model']}:${row['grantId']}`
      )
    ).toEqual(['RefreshToken:g1']);
  });

  it('finds a session by uid', async () => {
    const { Adapter } = setup();
    const sessions = new Adapter('Session');

    await sessions.upsert('s-id', { jti: 's-id', uid: 'uid-7' }, 60);

    await expect(sessions.findByUid('uid-7')).resolves.toMatchObject({
      uid: 'uid-7',
    });
  });

  it('reads clients from the mcp clients table, never a revoked one', async () => {
    const { prisma, Adapter } = setup();
    const clients = new Adapter('Client');

    await prisma.mcpClient.create({
      data: {
        clientId: 'mcp_ok',
        secretHash: 'hash',
        redirectUri: 'https://ai.example.com/cb',
        name: 'We.Assist',
      },
    });
    await prisma.mcpClient.create({
      data: {
        clientId: 'mcp_gone',
        secretHash: 'hash',
        redirectUri: 'https://ai.example.com/cb',
        name: 'Old',
        revokedAt: new Date(),
      },
    });

    await expect(clients.find('mcp_ok')).resolves.toEqual({
      client_id: 'mcp_ok',
      client_secret: 'hash',
      redirect_uris: ['https://ai.example.com/cb'],
    });
    await expect(clients.find('mcp_gone')).resolves.toBeUndefined();
    await expect(clients.find('unknown')).resolves.toBeUndefined();
  });
});
