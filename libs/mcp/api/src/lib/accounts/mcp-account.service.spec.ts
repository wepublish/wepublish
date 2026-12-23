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
      totpEnabled: true,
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

const stampOf = async (service: McpAccountService) => {
  const eligible = await service.eligibleUser('ada');
  assert.ok(eligible);

  return eligible.stamp;
};

describe('McpAccountService.eligibleUser', () => {
  it('keeps the password hash and the 2FA secret away from the session', async () => {
    const { service } = await setup();
    const eligible = await service.eligibleUser('ada');

    expect(eligible?.user).not.toHaveProperty('password');
    expect(eligible?.user).not.toHaveProperty('totpSecret');
  });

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

describe('the credential stamp', () => {
  it('stays the same while the credentials do', async () => {
    const { service } = await setup();

    expect(await stampOf(service)).toBe(await stampOf(service));
  });

  it.each([
    ['the password changes', { password: '$argon2id$v=19$hash-2' }],
    ['2FA is reset', { totpSecret: null, totpEnabled: false }],
    ['We.Publish login takes the account over', { wepublishLoginSubject: 's' }],
    ['the email address changes', { email: 'ada@new.example.com' }],
  ])('changes when %s', async (_, data) => {
    const { prisma, service } = await setup();
    const before = await stampOf(service);
    await prisma.user.update({ where: { id: 'ada' }, data });

    expect(await stampOf(service)).not.toBe(before);
  });

  it('ignores a 2FA setup that was opened but not finished', async () => {
    const { prisma, service } = await setup();
    const change = (data: Record<string, unknown>) =>
      prisma.user.update({ where: { id: 'ada' }, data });
    await change({ totpSecret: null, totpEnabled: false });
    const before = await stampOf(service);

    await change({ totpSecret: 'totp-2' });
    expect(await stampOf(service)).toBe(before);

    await change({ totpEnabled: true });
    expect(await stampOf(service)).not.toBe(before);
  });

  it('does not reveal the password hash', async () => {
    const { service } = await setup();

    expect(await stampOf(service)).not.toMatch(/argon2id|hash-1/);
  });
});

describe('McpAccountService.running', () => {
  it('asks once for each person, a few at a time, however many connections there are', async () => {
    const { prisma, service } = await setup();
    const people = Array.from({ length: 40 }, (_, i) => `p${i}`);

    for (const id of people) {
      await prisma.user.create({
        data: {
          id,
          email: `${id}@example.com`,
          active: true,
          roleIDs: ['can-login'],
          totpExempt: true,
        },
      });
    }

    const stamps = await Promise.all(
      people.map(async id => (await service.eligibleUser(id))?.stamp)
    );
    const grants = people.flatMap((accountId, i) =>
      [stamps[i], 'agreed with an old password'].map(stamp => ({
        accountId,
        stamp,
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      }))
    );

    let open = 0;
    let most = 0;
    const eligibleUser = service.eligibleUser.bind(service);
    const asked = vi
      .spyOn(service, 'eligibleUser')
      .mockImplementation(async id => {
        most = Math.max(most, ++open);
        await new Promise(resolve => setTimeout(resolve, 1));
        open--;

        return eligibleUser(id);
      });

    await expect(service.running(grants as never)).resolves.toEqual(
      people.flatMap(() => [true, false])
    );
    expect(asked).toHaveBeenCalledTimes(40);
    expect(most).toBeLessThanOrEqual(10);
  });
});

describe('McpAccountService.userForGrant', () => {
  it('accepts a grant the user agreed to with today‘s credentials', async () => {
    const { prisma, service } = await setup();
    await grantRow(prisma, await stampOf(service));

    await expect(service.userForGrant('ada', 'grant-1')).resolves.toMatchObject(
      { user: { id: 'ada' } }
    );
  });

  it('refuses the grant once the password changed', async () => {
    const { prisma, service } = await setup();
    await grantRow(prisma, await stampOf(service));
    await prisma.user.update({
      where: { id: 'ada' },
      data: { password: '$argon2id$v=19$hash-2' },
    });

    await expect(service.userForGrant('ada', 'grant-1')).resolves.toBeNull();
  });

  it('refuses the grant once 2FA was reset', async () => {
    const { prisma, service } = await setup();
    await grantRow(prisma, await stampOf(service));
    await prisma.user.update({
      where: { id: 'ada' },
      data: { totpSecret: null },
    });

    await expect(service.userForGrant('ada', 'grant-1')).resolves.toBeNull();
  });

  it('refuses a grant that expired', async () => {
    const { prisma, service } = await setup();
    await grantRow(prisma, await stampOf(service), {
      expiresAt: new Date(Date.now() - 1000),
    });

    await expect(service.userForGrant('ada', 'grant-1')).resolves.toBeNull();
  });

  it('refuses the grant of someone else who may connect', async () => {
    const { prisma, service } = await setup();
    await prisma.user.create({
      data: {
        id: 'eve',
        email: 'eve@example.com',
        active: true,
        roleIDs: ['can-login'],
        password: '$argon2id$v=19$hash-eve',
        totpSecret: null,
        totpEnabled: false,
        totpExempt: true,
      },
    });
    const eve = await service.eligibleUser('eve');
    assert.ok(eve);
    await grantRow(prisma, eve.stamp, { accountId: 'eve' });

    await expect(service.userForGrant('eve', 'grant-1')).resolves.toMatchObject(
      { user: { id: 'eve' } }
    );
    await expect(service.userForGrant('ada', 'grant-1')).resolves.toBeNull();
  });

  it('ends the connection of We.Publish staff when their editor session would end', async () => {
    const { prisma, service } = await setup();
    await prisma.user.update({
      where: { id: 'ada' },
      data: { wepublishLoginSubject: 'staff-1' },
    });
    const hours = (count: number) =>
      new Date(Date.now() - count * 60 * 60 * 1000);
    const grant = await grantRow(prisma, await stampOf(service), {
      createdAt: hours(11.9),
    });

    await expect(
      service.userForGrant('ada', 'grant-1')
    ).resolves.not.toBeNull();

    await prisma.mcpOAuthArtifact.update({
      where: { idHash: grant['idHash'] },
      data: { createdAt: hours(12.1) },
    });
    await expect(service.userForGrant('ada', 'grant-1')).resolves.toBeNull();
  });

  it('ends the connection once the 2FA exemption is taken away from someone without 2FA', async () => {
    const { prisma, service } = await setup();
    await prisma.user.update({
      where: { id: 'ada' },
      data: { totpEnabled: false, totpSecret: null, totpExempt: true },
    });
    await grantRow(prisma, await stampOf(service));

    await expect(
      service.userForGrant('ada', 'grant-1')
    ).resolves.not.toBeNull();

    await prisma.user.update({
      where: { id: 'ada' },
      data: { totpExempt: false },
    });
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
      impersonatedBy: null,
      canImpersonate: false,
      user: { id: 'ada' },
      roles: [{ id: 'can-login' }],
    });
  });
});
