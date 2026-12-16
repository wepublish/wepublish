import { AuthSessionType } from '@wepublish/authentication/api';
import assert from 'node:assert';
import { sha256 } from '../oauth/oauth-adapter';
import { memoryPrisma } from '../testing/memory-prisma';
import { McpAccountService } from './mcp-account.service';

const setup = async () => {
  const prisma = memoryPrisma();
  const auth = {
    sessionRestriction: vi.fn(
      async ({ user }: { user: { roleIDs: string[] } }) => ({
        placeholderEmail: false,
        restricted: false,
        roles: prisma.userRole.rows.filter(role =>
          user.roleIDs.includes(role['id'] as string)
        ),
      })
    ),
  };

  await prisma.userRole.create({
    data: { id: 'can-login', permissionIDs: ['CAN_LOGIN_EDITOR'] },
  });
  await prisma.userRole.create({
    data: { id: 'reader', permissionIDs: ['CAN_GET_ARTICLES'] },
  });
  await prisma.user.create({
    data: {
      id: 'ada',
      email: 'ada@example.com',
      active: true,
      roleIDs: ['can-login'],
      password: '$argon2id$v=19$hash-1',
      totpSecret: 'totp-1',
    },
  });

  return {
    prisma,
    auth,
    service: new McpAccountService(prisma as never, auth as never),
  };
};

const grantRow = async (
  prisma: Awaited<ReturnType<typeof setup>>['prisma'],
  stamp: string,
  overrides: Record<string, unknown> = {}
) =>
  prisma.mcpOAuthArtifact.create({
    data: {
      model: 'Grant',
      idHash: sha256('grant-1'),
      accountId: 'ada',
      stamp,
      expiresAt: new Date(Date.now() + 60_000),
      ...overrides,
    },
  });

describe('McpAccountService.eligibleUser', () => {
  it('lets an active user who may use the editor connect', async () => {
    const { service } = await setup();

    await expect(service.eligibleUser('ada')).resolves.toMatchObject({
      user: { id: 'ada' },
    });
  });

  it.each([
    ['an inactive user', { active: false }],
    ['a user without CAN_LOGIN_EDITOR', { roleIDs: ['reader'] }],
  ])('refuses %s', async (_, change) => {
    const { prisma, service } = await setup();
    await prisma.user.update({ where: { id: 'ada' }, data: change });

    await expect(service.eligibleUser('ada')).resolves.toBeNull();
  });

  it('refuses a user who does not exist', async () => {
    const { service } = await setup();

    await expect(service.eligibleUser('nobody')).resolves.toBeNull();
  });

  it('reads the user anew every time, so a role change counts at once', async () => {
    const { prisma, service } = await setup();

    await expect(service.eligibleUser('ada')).resolves.not.toBeNull();
    await prisma.user.update({
      where: { id: 'ada' },
      data: { roleIDs: ['reader'] },
    });
    await expect(service.eligibleUser('ada')).resolves.toBeNull();
  });
});

describe('McpAccountService.stamp', () => {
  it('stays the same while password and 2FA do', async () => {
    const { service } = await setup();
    const user = { password: 'p', totpSecret: 't' };

    expect(service.stamp(user)).toBe(service.stamp({ ...user }));
  });

  it.each([
    ['the password changes', { password: 'p2', totpSecret: 't' }],
    ['2FA is reset', { password: 'p', totpSecret: null }],
  ])('changes when %s', async (_, changed) => {
    const { service } = await setup();

    expect(service.stamp({ password: 'p', totpSecret: 't' })).not.toBe(
      service.stamp(changed)
    );
  });

  it('does not reveal the password hash', async () => {
    const { service } = await setup();

    const stamp = service.stamp({
      password: '$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA',
      totpSecret: null,
    });

    expect(stamp).not.toContain('argon2id');
    expect(stamp).not.toContain('aGFzaA');
  });
});

describe('McpAccountService.userForGrant', () => {
  it('accepts a grant the user agreed to with today‘s credentials', async () => {
    const { prisma, service } = await setup();
    const user = await prisma.user.findUnique({ where: { id: 'ada' } });
    await grantRow(prisma, service.stamp(user as never));

    await expect(service.userForGrant('ada', 'grant-1')).resolves.toMatchObject(
      { user: { id: 'ada' } }
    );
  });

  it('refuses the grant once the password changed', async () => {
    const { prisma, service } = await setup();
    const user = await prisma.user.findUnique({ where: { id: 'ada' } });
    await grantRow(prisma, service.stamp(user as never));
    await prisma.user.update({
      where: { id: 'ada' },
      data: { password: '$argon2id$v=19$hash-2' },
    });

    await expect(service.userForGrant('ada', 'grant-1')).resolves.toBeNull();
  });

  it('refuses the grant once 2FA was reset', async () => {
    const { prisma, service } = await setup();
    const user = await prisma.user.findUnique({ where: { id: 'ada' } });
    await grantRow(prisma, service.stamp(user as never));
    await prisma.user.update({
      where: { id: 'ada' },
      data: { totpSecret: null },
    });

    await expect(service.userForGrant('ada', 'grant-1')).resolves.toBeNull();
  });

  it.each([
    ['of someone else', { accountId: 'eve' }],
    ['that expired', { expiresAt: new Date(Date.now() - 1000) }],
  ])('refuses a grant %s', async (_, overrides) => {
    const { prisma, service } = await setup();
    const user = await prisma.user.findUnique({ where: { id: 'ada' } });
    await grantRow(prisma, service.stamp(user as never), overrides);

    await expect(service.userForGrant('ada', 'grant-1')).resolves.toBeNull();
  });

  it('refuses a grant that is gone', async () => {
    const { service } = await setup();

    await expect(service.userForGrant('ada', 'grant-1')).resolves.toBeNull();
  });
});

describe('McpAccountService.session', () => {
  it('builds the user session resolvers see, marked as coming from /mcp', async () => {
    const { service } = await setup();
    const eligible = await service.eligibleUser('ada');
    const expiresAt = new Date(Date.now() + 60_000);

    assert.ok(eligible);
    expect(
      service.session(eligible, {
        grantId: 'grant-1',
        expiresAt,
        clientName: 'Open WebUI',
      })
    ).toMatchObject({
      type: AuthSessionType.User,
      id: 'mcp:grant-1',
      mcpClient: 'Open WebUI',
      token: '',
      expiresAt,
      restricted: false,
      user: { id: 'ada' },
      roles: [{ id: 'can-login' }],
    });
  });
});
