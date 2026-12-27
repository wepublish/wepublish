import { ForbiddenException } from '@nestjs/common';
import { AuthSessionType, UserSession } from '@wepublish/authentication/api';
import {
  CanResetUserTotp,
  HOLDS_PERMISSIONS_NOT_HELD,
} from '@wepublish/permissions';
import { addPredefinedPermissions } from '@wepublish/permissions/api';
import { PermissionCeiling } from '@wepublish/user/api';
import { TotpResolver } from './totp.resolver';

const ROLES: Record<string, { id: string; permissionIDs: string[] }> = {
  admin: { id: 'admin', permissionIDs: [] },
  support: { id: 'support', permissionIDs: [CanResetUserTotp.id] },
};

const USERS: Record<string, { roleIDs: string[] }> = {
  boss: { roleIDs: ['admin'] },
  colleague: { roleIDs: ['support'] },
};

const prisma = {
  userRole: {
    findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
      where.id.in.map(id => ROLES[id]),
  },
  user: {
    findUnique: async ({ where }: { where: { id: string } }) =>
      USERS[where.id] ?? null,
  },
};

const support = {
  type: AuthSessionType.User,
  roles: [addPredefinedPermissions(ROLES['support'])],
} as unknown as UserSession;

const setup = () => {
  const totp = { resetTotp: vi.fn(async () => true) };
  const auth = { revokeUserSessions: vi.fn(async () => undefined) };
  const resolver = new TotpResolver(
    totp as never,
    auth as never,
    new PermissionCeiling(prisma as never)
  );

  return { totp, auth, resolver };
};

describe('TotpResolver.resetUserTotp', () => {
  it('refuses to reset the second factor of an account holding more', async () => {
    const { totp, auth, resolver } = setup();

    await expect(resolver.resetUserTotp('boss', support)).rejects.toEqual(
      new ForbiddenException(HOLDS_PERMISSIONS_NOT_HELD)
    );
    expect(totp.resetTotp).not.toHaveBeenCalled();
    expect(auth.revokeUserSessions).not.toHaveBeenCalled();
  });

  it('resets it for an account holding no more', async () => {
    const { totp, resolver } = setup();

    await expect(resolver.resetUserTotp('colleague', support)).resolves.toBe(
      true
    );
    expect(totp.resetTotp).toHaveBeenCalledWith('colleague');
  });
});
