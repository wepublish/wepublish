import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { OrganizationMemberRole } from '@prisma/client';
import {
  BLOCKED_API_TOKEN,
  EXPIRED_API_TOKEN,
} from '@wepublish/authentication/api';
import {
  CanCreateApiToken,
  CanDeleteOtherOrganizationEvents,
  CanGetOtherOrganizationEvents,
  CanGetOtherOrganizations,
  CanUpdateOrganization,
  CanUpdateOtherOrganizationEvents,
  CanUpdateOtherOrganizations,
} from '@wepublish/permissions';

import {
  API_TOKEN_PREFIX,
  hashApiToken,
  prefixOf,
  verifyApiToken,
} from './api-token.crypto';
import { SortOrder } from '@wepublish/utils/api';

import { ApiTokenSort, ApiTokenStatus } from './api-token.model';
import { ApiTokenService, createApiTokenOrder } from './api-token.service';

const creatorRole = (permissionIDs: string[]) => ({
  id: 'r1',
  permissionIDs,
});

const prismaMock = ({
  users = [
    { id: 'u1', email: 'u1@example.test', active: true, roleIDs: ['r1'] },
  ],
  roles = [
    creatorRole([
      'CAN_CREATE_API_TOKEN',
      'CAN_GET_EVENTS',
      'CAN_DELETE_ARTICLE',
    ]),
  ],
}: { users?: any[]; roles?: any[] } = {}) => {
  const store: any[] = [];
  const organizations = [{ id: 'org-a' }, { id: 'org-b' }];
  const memberships: Array<{
    userId: string;
    organizationId: string;
    role?: OrganizationMemberRole;
  }> = [];
  roles = [
    ...roles,
    { id: 'admin', permissionIDs: [] },
    { id: 'editor', permissionIDs: [] },
    {
      id: 'organisation-admin',
      permissionIDs: [CanUpdateOtherOrganizations.id],
    },
  ];

  return {
    store,
    users,
    memberships,
    organization: {
      findUnique: vi.fn(
        async ({ where }: any) =>
          organizations.find(organization => organization.id === where.id) ??
          null
      ),
    },
    organizationMember: {
      findUnique: vi.fn(async ({ where: { userId_organizationId } }: any) => {
        const membership = memberships.find(
          ({ userId, organizationId }) =>
            userId === userId_organizationId.userId &&
            organizationId === userId_organizationId.organizationId
        );

        return membership ?
            { role: OrganizationMemberRole.Member, ...membership }
          : null;
      }),
    },
    user: {
      findUnique: vi.fn(
        async ({ where }: any) =>
          users.find(user => user.id === where.id) ?? null
      ),
    },
    userRole: {
      findMany: vi.fn(async ({ where }: any) =>
        roles.filter(r => where.id.in.includes(r.id))
      ),
    },
    apiToken: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: `id-${store.length}`, ...data };
        store.push(row);
        return row;
      }),
      findMany: vi.fn(async ({ where }: any) =>
        store.filter(r => r.prefix === where.prefix)
      ),
      update: vi.fn(async ({ where, data }: any) => {
        const row = store.find(r => r.id === where.id);
        Object.assign(row, data);
        return row;
      }),
    },
  };
};

const service = (prisma: any) => new ApiTokenService(prisma as any);

const inDays = (days: number) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000);

describe('createToken', () => {
  const creator = {
    userId: 'u1',
    permissions: ['CAN_GET_EVENTS'],
    organizationIds: [],
  };

  it('refuses a token that never expires', async () => {
    await expect(
      service(prismaMock()).createToken(
        { name: 'Forever', scopes: [], expiresAt: null as never },
        { userId: 'u1', permissions: [], organizationIds: [] }
      )
    ).rejects.toThrow(/expiry/i);
  });

  it('refuses an expiry more than three years out', async () => {
    await expect(
      service(prismaMock()).createToken(
        { name: 'Too long', scopes: [], expiresAt: inDays(366 * 3 + 2) },
        { userId: 'u1', permissions: [], organizationIds: [] }
      )
    ).rejects.toThrow(/three years/i);
  });

  it('refuses an expiry that has already passed', async () => {
    await expect(
      service(prismaMock()).createToken(
        { name: 'Stale', scopes: [], expiresAt: inDays(-1) },
        { userId: 'u1', permissions: [], organizationIds: [] }
      )
    ).rejects.toThrow(/future/i);
  });

  it('accepts an expiry just inside three years', async () => {
    const prisma = prismaMock();

    await expect(
      service(prisma).createToken(
        {
          name: 'Long lived',
          scopes: ['CAN_GET_EVENTS'],
          expiresAt: inDays(365 * 3),
        },
        creator
      )
    ).resolves.toBeTruthy();
  });

  it('returns the secret exactly once and stores only its hash', async () => {
    const prisma = prismaMock();

    const { token, apiToken } = await service(prisma).createToken(
      {
        name: 'Print Import',
        scopes: ['CAN_GET_EVENTS'],
        expiresAt: inDays(30),
      },
      {
        userId: 'u1',
        permissions: ['CAN_GET_EVENTS'],
        organizationIds: [],
      }
    );

    expect(token).toMatch(new RegExp(`^${API_TOKEN_PREFIX}`));
    expect(await verifyApiToken(prisma.store[0].tokenHash, token)).toBe(true);
    expect(prisma.store[0].tokenHash).not.toContain(token);
    expect(JSON.stringify(apiToken)).not.toContain(token);
  });

  it('stores a prefix so a key can be identified without its secret', async () => {
    const prisma = prismaMock();

    const { token } = await service(prisma).createToken(
      { name: 'k', scopes: [], expiresAt: inDays(30) },
      { userId: 'u1', permissions: [], organizationIds: [] }
    );

    expect(token.startsWith(prisma.store[0].prefix)).toBe(true);
  });

  it('refuses to grant a permission the creator does not hold', async () => {
    const prisma = prismaMock();

    await expect(
      service(prisma).createToken(
        { name: 'escalate', scopes: ['CAN_DELETE_ARTICLE'] },
        {
          userId: 'u1',
          permissions: ['CAN_GET_EVENTS'],
          organizationIds: [],
        }
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('names the permission it refused, so the error is actionable', async () => {
    const prisma = prismaMock();

    await expect(
      service(prisma).createToken(
        { name: 'escalate', scopes: ['CAN_DELETE_ARTICLE'] },
        { userId: 'u1', permissions: [], organizationIds: [] }
      )
    ).rejects.toThrow(/CAN_DELETE_ARTICLE/);
  });
});

describe('binding a key to an organisation', () => {
  const create = (
    prisma: any,
    organizationId: string | null | undefined,
    creator: {
      permissions?: string[];
      organizationIds?: string[];
      scopes?: string[];
    } = {}
  ) =>
    service(prisma).createToken(
      {
        name: 'Dampfzentrale import',
        scopes: creator.scopes ?? [CanUpdateOrganization.id],
        expiresAt: inDays(30),
        organizationId,
      },
      {
        userId: 'u1',
        permissions: creator.permissions ?? [CanUpdateOrganization.id],
        organizationIds: creator.organizationIds ?? [],
      }
    );

  it('keeps a key without an organisation a platform key', async () => {
    const prisma = prismaMock();

    await create(prisma, undefined);

    expect(prisma.store[0].organizationId).toBeNull();
  });

  it('lets a member bind a key to their organisation', async () => {
    const prisma = prismaMock();

    const { apiToken } = await create(prisma, 'org-a', {
      organizationIds: ['org-a'],
    });

    expect(apiToken.organizationId).toBe('org-a');
    expect(prisma.store[0].organizationId).toBe('org-a');
  });

  it('refuses to bind a key to an organisation the creator does not belong to', async () => {
    const prisma = prismaMock();

    await expect(
      create(prisma, 'org-b', { organizationIds: ['org-a'] })
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.apiToken.create).not.toHaveBeenCalled();
  });

  it('does not let CAN_CREATE_API_TOKEN alone bind a key to a foreign organisation', async () => {
    const prisma = prismaMock();

    await expect(
      create(prisma, 'org-b', {
        permissions: [CanCreateApiToken.id, CanUpdateOrganization.id],
      })
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets whoever may update any organisation bind a key to any of them', async () => {
    const prisma = prismaMock();

    const { apiToken } = await create(prisma, 'org-b', {
      permissions: [CanUpdateOtherOrganizations.id, CanUpdateOrganization.id],
    });

    expect(apiToken.organizationId).toBe('org-b');
  });

  it('does not count reading or editing other organisations‘ events as leave to bind', async () => {
    const prisma = prismaMock();

    await expect(
      create(prisma, 'org-b', {
        permissions: [
          CanGetOtherOrganizations.id,
          CanUpdateOtherOrganizationEvents.id,
          CanUpdateOrganization.id,
        ],
      })
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses an organisation that does not exist', async () => {
    const prisma = prismaMock();

    await expect(
      create(prisma, 'org-gone', {
        permissions: [CanUpdateOtherOrganizations.id, CanUpdateOrganization.id],
      })
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.apiToken.create).not.toHaveBeenCalled();
  });

  it.each([
    CanGetOtherOrganizationEvents,
    CanUpdateOtherOrganizationEvents,
    CanDeleteOtherOrganizationEvents,
    CanGetOtherOrganizations,
    CanUpdateOtherOrganizations,
  ])(
    'refuses to give a bound key $id, which would reach past its organisation',
    async permission => {
      const prisma = prismaMock();

      await expect(
        create(prisma, 'org-a', {
          organizationIds: ['org-a'],
          permissions: [permission.id],
          scopes: [permission.id],
        })
      ).rejects.toThrow(
        expect.objectContaining({
          constructor: BadRequestException,
          message: expect.stringContaining(permission.id),
        })
      );
      expect(prisma.apiToken.create).not.toHaveBeenCalled();
    }
  );

  it('still lets a platform key carry cross-organisation permissions', async () => {
    const prisma = prismaMock();

    await expect(
      create(prisma, null, {
        permissions: [CanUpdateOtherOrganizationEvents.id],
        scopes: [CanUpdateOtherOrganizationEvents.id],
      })
    ).resolves.toBeTruthy();
  });
});

describe('resolveToken', () => {
  const valid = {
    name: 'k',
    scopes: ['CAN_GET_EVENTS'],
    expiresAt: inDays(30),
    revokedAt: null,
    createdById: 'u1',
  };

  const stored = async (prisma: any, over: Record<string, unknown> = {}) => {
    prisma.store.push({
      ...valid,
      id: 'a',
      prefix: prefixOf('wep_x'),
      tokenHash: await hashApiToken('wep_x'),
      ...over,
    });

    return service(prisma).resolveToken('wep_x');
  };

  it('names the creator, so actions can be attributed to them', async () => {
    const resolved = await stored(prismaMock());

    expect(resolved?.creator).toEqual({ id: 'u1', email: 'u1@example.test' });
  });

  it('refuses a token whose creator was deleted', async () => {
    const resolving = stored(prismaMock(), { createdById: null });

    await expect(resolving).rejects.toThrow(UnauthorizedException);
    await expect(resolving).rejects.toThrow(/created .* no longer exists/);
  });

  it('marks a refusal for its creator, so the request stops instead of running anonymously', async () => {
    await expect(stored(prismaMock({ users: [] }))).rejects.toMatchObject({
      cause: BLOCKED_API_TOKEN,
    });
  });

  it('refuses a token whose creator is inactive', async () => {
    const prisma = prismaMock({
      users: [
        { id: 'u1', email: 'u1@example.test', active: false, roleIDs: ['r1'] },
      ],
    });

    await expect(stored(prisma)).rejects.toThrow(UnauthorizedException);
  });

  it('refuses a token whose creator may no longer create api tokens', async () => {
    const prisma = prismaMock({ roles: [creatorRole(['CAN_GET_EVENTS'])] });
    const resolving = stored(prisma);

    await expect(resolving).rejects.toThrow(UnauthorizedException);
    await expect(resolving).rejects.toThrow(/CAN_CREATE_API_TOKEN/);
  });

  it('drops a scope its creator no longer holds and keeps the rest', async () => {
    const prisma = prismaMock({
      roles: [creatorRole(['CAN_CREATE_API_TOKEN', 'CAN_GET_EVENTS'])],
    });

    const resolved = await stored(prisma, {
      scopes: ['CAN_GET_EVENTS', 'CAN_DELETE_ARTICLE'],
    });

    expect(resolved?.permissions).toEqual(['CAN_GET_EVENTS']);
  });

  it('lets an admin‘s token keep every scope', async () => {
    const prisma = prismaMock({
      users: [
        {
          id: 'u1',
          email: 'u1@example.test',
          active: true,
          roleIDs: ['admin'],
        },
      ],
      roles: [{ id: 'admin', permissionIDs: [] }],
    });

    const resolved = await stored(prisma, {
      scopes: ['CAN_CREATE_ARTICLE', 'CAN_DELETE_ARTICLE'],
    });

    expect(resolved?.permissions).toEqual([
      'CAN_CREATE_ARTICLE',
      'CAN_DELETE_ARTICLE',
    ]);
  });

  it('does not count a refused call as a use of the token', async () => {
    const prisma = prismaMock({ users: [] });

    await expect(stored(prisma)).rejects.toThrow(UnauthorizedException);
    expect(prisma.apiToken.update).not.toHaveBeenCalled();
  });

  it('resolves a live token to its own scopes, not its creator‘s', async () => {
    const prisma = prismaMock();
    const { token } = await service(prisma).createToken(
      { name: 'k', scopes: ['CAN_GET_EVENTS'], expiresAt: inDays(30) },
      {
        userId: 'u1',
        permissions: ['CAN_GET_EVENTS', 'CAN_DELETE_ARTICLE'],
        organizationIds: [],
      }
    );

    const resolved = await service(prisma).resolveToken(token);

    expect(resolved?.permissions).toEqual(['CAN_GET_EVENTS']);
  });

  it('rejects an unknown token', async () => {
    const prisma = prismaMock();

    expect(await service(prisma).resolveToken('wep_nope')).toBeNull();
  });

  it('rejects a token that only shares the visible prefix', async () => {
    const prisma = prismaMock();
    const { token } = await service(prisma).createToken(
      { name: 'k', scopes: [], expiresAt: inDays(30) },
      { userId: 'u1', permissions: [] }
    );

    expect(
      await service(prisma).resolveToken(`${prefixOf(token)}forged`)
    ).toBeNull();
  });

  it('picks the matching key when two keys share a prefix', async () => {
    const prisma = prismaMock();
    prisma.store.push(
      {
        ...valid,
        id: 'other',
        prefix: prefixOf('wep_x'),
        tokenHash: await hashApiToken('wep_x_other'),
      },
      {
        ...valid,
        id: 'mine',
        prefix: prefixOf('wep_x'),
        tokenHash: await hashApiToken('wep_x'),
      }
    );

    expect((await service(prisma).resolveToken('wep_x'))?.apiToken.id).toBe(
      'mine'
    );
  });

  it('rejects a revoked token', async () => {
    const prisma = prismaMock();
    prisma.store.push({
      ...valid,
      id: 'a',
      prefix: prefixOf('wep_x'),
      tokenHash: await hashApiToken('wep_x'),
      revokedAt: new Date(),
    });

    expect(await service(prisma).resolveToken('wep_x')).toBeNull();
  });

  it('rejects an expired token loudly, so the integrator knows to rotate it', async () => {
    const prisma = prismaMock();
    prisma.store.push({
      ...valid,
      id: 'a',
      prefix: prefixOf('wep_x'),
      tokenHash: await hashApiToken('wep_x'),
      expiresAt: new Date(Date.now() - 1000),
    });

    const resolving = service(prisma).resolveToken('wep_x');

    await expect(resolving).rejects.toThrow(UnauthorizedException);
    await expect(resolving).rejects.toMatchObject({ cause: EXPIRED_API_TOKEN });
  });

  it('accepts a token that has not expired yet', async () => {
    const prisma = prismaMock();
    prisma.store.push({
      ...valid,
      id: 'a',
      prefix: prefixOf('wep_x'),
      tokenHash: await hashApiToken('wep_x'),
      expiresAt: new Date(Date.now() + 60_000),
    });

    expect(await service(prisma).resolveToken('wep_x')).not.toBeNull();
  });

  it('records last use, but not on every request', async () => {
    const prisma = prismaMock();
    prisma.store.push({
      ...valid,
      id: 'a',
      prefix: prefixOf('wep_x'),
      tokenHash: await hashApiToken('wep_x'),
      lastUsedAt: new Date(),
    });

    await service(prisma).resolveToken('wep_x');

    expect(prisma.apiToken.update).not.toHaveBeenCalled();
  });

  it('records last use when the stored stamp is stale', async () => {
    const prisma = prismaMock();
    prisma.store.push({
      ...valid,
      id: 'a',
      prefix: prefixOf('wep_x'),
      tokenHash: await hashApiToken('wep_x'),
      lastUsedAt: new Date(Date.now() - 3600_000),
    });

    await service(prisma).resolveToken('wep_x');

    expect(prisma.apiToken.update).toHaveBeenCalled();
  });

  describe('a key bound to an organisation', () => {
    const creator = (...roleIDs: string[]) =>
      prismaMock({
        users: [
          {
            id: 'u1',
            email: 'u1@example.test',
            active: true,
            roleIDs: ['r1', ...roleIDs],
          },
        ],
      });

    const bound = (
      prisma: ReturnType<typeof prismaMock>,
      organizationId: string | null = 'org-a'
    ) => stored(prisma, { organizationId });

    it('works while its creator is still a member of the organisation', async () => {
      const prisma = creator();
      prisma.memberships.push({ userId: 'u1', organizationId: 'org-a' });

      expect(await bound(prisma)).not.toBeNull();
    });

    it('acts with the role its creator holds in the organisation', async () => {
      const prisma = creator();
      prisma.memberships.push({
        userId: 'u1',
        organizationId: 'org-a',
        role: OrganizationMemberRole.Admin,
      });

      expect((await bound(prisma))?.organizationRole).toBe(
        OrganizationMemberRole.Admin
      );
    });

    it('acts as owner for a creator outside the organisation who may update any organisation', async () => {
      expect((await bound(creator('admin')))?.organizationRole).toBe(
        OrganizationMemberRole.Owner
      );
    });

    it('has no role as a platform key', async () => {
      expect((await bound(creator(), null))?.organizationRole).toBeNull();
    });

    it('stops working once its creator has left the organisation', async () => {
      const prisma = creator('editor');
      prisma.memberships.push({ userId: 'u1', organizationId: 'org-b' });

      expect(await bound(prisma)).toBeNull();
      expect(prisma.apiToken.update).not.toHaveBeenCalled();
    });

    it.each(['organisation-admin', 'admin'])(
      'keeps working for a creator outside the organisation whose role %s may update any organisation',
      async role => {
        expect(await bound(creator(role))).not.toBeNull();
      }
    );

    it('stops working once a creator outside the organisation loses leave to update any organisation', async () => {
      expect(await bound(creator('editor'))).toBeNull();
    });

    it('does not look up memberships for a platform key', async () => {
      const prisma = creator();

      expect(await bound(prisma, null)).not.toBeNull();
      expect(prisma.organizationMember.findUnique).not.toHaveBeenCalled();
    });
  });
});

describe('creatorCheck', () => {
  const key = (over: Record<string, unknown> = {}) => ({
    createdById: 'u1',
    scopes: ['CAN_GET_EVENTS', 'CAN_DELETE_ARTICLE'],
    ...over,
  });

  it('is ok while the creator holds every scope of the key', async () => {
    expect(await service(prismaMock()).creatorCheck(key())).toMatchObject({
      state: 'Ok',
      blockedReason: null,
      missingScopes: [],
    });
  });

  it('is blocked once the creator is deleted', async () => {
    expect(
      await service(prismaMock()).creatorCheck(key({ createdById: null }))
    ).toMatchObject({ state: 'Blocked', blockedReason: 'CreatorMissing' });
  });

  it('is blocked while the creator is inactive', async () => {
    const prisma = prismaMock({
      users: [
        { id: 'u1', email: 'u1@example.test', active: false, roleIDs: ['r1'] },
      ],
    });

    expect(await service(prisma).creatorCheck(key())).toMatchObject({
      state: 'Blocked',
      blockedReason: 'CreatorInactive',
    });
  });

  it('is blocked when the creator may no longer create api keys', async () => {
    const prisma = prismaMock({ roles: [creatorRole(['CAN_GET_EVENTS'])] });

    expect(await service(prisma).creatorCheck(key())).toMatchObject({
      state: 'Blocked',
      blockedReason: 'CreatorMayNotCreateApiTokens',
    });
  });

  it('is limited by the scopes the creator no longer holds, and names them', async () => {
    const prisma = prismaMock({
      roles: [creatorRole(['CAN_CREATE_API_TOKEN', 'CAN_GET_EVENTS'])],
    });

    expect(await service(prisma).creatorCheck(key())).toMatchObject({
      state: 'Limited',
      blockedReason: null,
      missingScopes: ['CAN_DELETE_ARTICLE'],
    });
  });
});

describe('ownership scoping', () => {
  const rows = (store: any[]) => {
    store.push(
      { id: 'mine', name: 'mine', createdById: 'u1', scopes: [] },
      { id: 'theirs', name: 'theirs', createdById: 'u2', scopes: [] }
    );
  };

  const listPrisma = () => {
    const store: any[] = [];
    return {
      store,
      apiToken: {
        count: vi.fn(
          async ({ where }: any) =>
            store.filter(
              r => !where?.createdById || r.createdById === where.createdById
            ).length
        ),
        findMany: vi.fn(async ({ where }: any) =>
          store.filter(
            r => !where?.createdById || r.createdById === where.createdById
          )
        ),
        update: vi.fn(),
        findUnique: vi.fn(
          async ({ where }: any) => store.find(r => r.id === where.id) ?? null
        ),
      },
    };
  };

  it('shows only your own tokens by default', async () => {
    const prisma = listPrisma();
    rows(prisma.store);

    const result = await service(prisma).getApiTokens(
      {},
      {
        userId: 'u1',
        canSeeAll: false,
      }
    );

    expect(result.nodes.map((n: any) => n.id)).toEqual(['mine']);
  });

  it('shows everyone‘s tokens when the caller may see all', async () => {
    const prisma = listPrisma();
    rows(prisma.store);

    const result = await service(prisma).getApiTokens(
      {},
      {
        userId: 'u1',
        canSeeAll: true,
      }
    );

    expect(result.nodes.map((n: any) => n.id)).toEqual(['mine', 'theirs']);
  });

  it('narrows to one creator when the caller may see all', async () => {
    const prisma = listPrisma();
    rows(prisma.store);

    const result = await service(prisma).getApiTokens(
      { createdById: 'u2' },
      { userId: 'u1', canSeeAll: true }
    );

    expect(result.nodes.map((n: any) => n.id)).toEqual(['theirs']);
  });

  it('ignores the creator filter for a caller who only sees their own', async () => {
    const prisma = listPrisma();
    rows(prisma.store);

    const result = await service(prisma).getApiTokens(
      { createdById: 'u2' },
      { userId: 'u1', canSeeAll: false }
    );

    expect(result.nodes.map((n: any) => n.id)).toEqual(['mine']);
  });

  const whereFor = async (status: ApiTokenStatus) => {
    const prisma = listPrisma();

    await service(prisma).getApiTokens(
      { status },
      { userId: 'u1', canSeeAll: true }
    );

    return prisma.apiToken.findMany.mock.calls[0][0].where;
  };

  it('narrows to the keys that still work', async () => {
    expect(await whereFor(ApiTokenStatus.Active)).toMatchObject({
      revokedAt: null,
      expiresAt: { gt: expect.any(Date) },
    });
  });

  it('narrows to the keys that ran out', async () => {
    expect(await whereFor(ApiTokenStatus.Expired)).toMatchObject({
      revokedAt: null,
      expiresAt: { lte: expect.any(Date) },
    });
  });

  it('narrows to the keys that were taken away', async () => {
    expect(await whereFor(ApiTokenStatus.Revoked)).toMatchObject({
      revokedAt: { not: null },
    });
  });

  it('refuses to revoke someone else‘s token', async () => {
    const prisma = listPrisma();
    rows(prisma.store);

    await expect(
      service(prisma).revokeToken('theirs', {
        userId: 'u1',
        canRevokeAll: false,
      })
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows revoking your own token', async () => {
    const prisma = listPrisma();
    rows(prisma.store);

    await service(prisma).revokeToken('mine', {
      userId: 'u1',
      canRevokeAll: false,
    });

    expect(prisma.apiToken.update).toHaveBeenCalled();
  });

  it('allows revoking anyone‘s token with the broader permission', async () => {
    const prisma = listPrisma();
    rows(prisma.store);

    await service(prisma).revokeToken('theirs', {
      userId: 'u1',
      canRevokeAll: true,
    });

    expect(prisma.apiToken.update).toHaveBeenCalled();
  });
});

describe('sorting the key list', () => {
  it('sorts by status: working keys, then expired, then revoked', () => {
    expect(
      createApiTokenOrder(ApiTokenSort.Status, SortOrder.Ascending)
    ).toEqual([
      { revokedAt: { sort: 'asc', nulls: 'first' } },
      { expiresAt: 'desc' },
    ]);
    expect(
      createApiTokenOrder(ApiTokenSort.Status, SortOrder.Descending)
    ).toEqual([
      { revokedAt: { sort: 'desc', nulls: 'last' } },
      { expiresAt: 'asc' },
    ]);
  });

  it('sorts by the expiry date', () => {
    expect(
      createApiTokenOrder(ApiTokenSort.ExpiresAt, SortOrder.Ascending)
    ).toEqual({ expiresAt: 'asc' });
  });

  it('sorts by the owner‘s name, then first name', () => {
    expect(
      createApiTokenOrder(ApiTokenSort.Owner, SortOrder.Descending)
    ).toEqual([
      { createdBy: { name: 'desc' } },
      { createdBy: { firstName: 'desc' } },
    ]);
  });

  it('sorts by the number of permissions, across pages', async () => {
    const store = [
      { id: 'two', scopes: ['A', 'B'], createdAt: new Date(3) },
      { id: 'none', scopes: [], createdAt: new Date(2) },
      { id: 'three', scopes: ['A', 'B', 'C'], createdAt: new Date(1) },
    ];
    const prisma = {
      apiToken: {
        count: vi.fn(async () => store.length),
        findMany: vi.fn(async () => store),
      },
    };

    const page = (skip: number) =>
      service(prisma).getApiTokens(
        {
          sort: ApiTokenSort.ScopeCount,
          order: SortOrder.Descending,
          take: 2,
          skip,
        },
        { userId: 'u1', canSeeAll: true }
      );

    expect((await page(0)).nodes.map(n => n.id)).toEqual(['three', 'two']);
    expect((await page(0)).pageInfo.hasNextPage).toBe(true);
    expect((await page(2)).nodes.map(n => n.id)).toEqual(['none']);
  });
});
