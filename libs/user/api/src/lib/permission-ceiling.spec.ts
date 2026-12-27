import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  ApiTokenSession,
  AuthSessionType,
  UserSession,
} from '@wepublish/authentication/api';
import {
  CanCreateUser,
  CanCreateUserRole,
  CanDeleteUser,
  CanDeleteUserRole,
  CanGetUsers,
  GRANTS_PERMISSIONS_NOT_HELD,
  HOLDS_PERMISSIONS_NOT_HELD,
} from '@wepublish/permissions';
import { addPredefinedPermissions } from '@wepublish/permissions/api';
import { PermissionCeiling } from './permission-ceiling';
import { UserResolver } from './user.resolver';
import { UserRoleResolver } from './user-role.resolver';

const STAFF_PERMISSIONS = [
  CanGetUsers.id,
  CanCreateUser.id,
  CanDeleteUser.id,
  CanCreateUserRole.id,
  CanDeleteUserRole.id,
];

const ROLES: Record<string, { id: string; permissionIDs: string[] }> = {
  admin: { id: 'admin', permissionIDs: [] },
  staff: { id: 'staff', permissionIDs: STAFF_PERMISSIONS },
  reader: { id: 'reader', permissionIDs: [] },
  stale: { id: 'stale', permissionIDs: ['CAN_DO_SOMETHING_REMOVED'] },
};

const USERS: Record<string, { id: string; roleIDs: string[] }> = {
  boss: { id: 'boss', roleIDs: ['admin'] },
  colleague: { id: 'colleague', roleIDs: ['staff'] },
  reader: { id: 'reader', roleIDs: ['reader', 'stale'] },
};

const prisma = {
  userRole: {
    findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
      where.id.in.flatMap(id => (ROLES[id] ? [ROLES[id]] : [])),
  },
  user: {
    findUnique: async ({ where }: { where: { id: string } }) =>
      USERS[where.id] ?? null,
  },
};

const sessionOf = (...roleIDs: string[]) =>
  ({
    type: AuthSessionType.User,
    user: { id: 'me' },
    roles: roleIDs.map(id => addPredefinedPermissions(ROLES[id])),
  }) as unknown as UserSession;

const staff = sessionOf('staff');
const admin = sessionOf('admin');

const setup = () => {
  const ceiling = new PermissionCeiling(prisma as never);
  const users = {
    createUser: vi.fn(async () => ({})),
    updateUser: vi.fn(async () => ({})),
    resetPassword: vi.fn(async () => ({})),
    deleteUser: vi.fn(async () => ({})),
  };
  const roles = {
    createUserRole: vi.fn(async () => ({})),
    updateUserRole: vi.fn(async () => ({})),
    deleteUserRole: vi.fn(async () => ({})),
  };
  const userResolver = new UserResolver(
    users as never,
    { load: async (id: string) => USERS[id] ?? null } as never,
    {} as never,
    ceiling
  );
  const roleResolver = new UserRoleResolver(
    roles as never,
    { load: async (id: string) => ROLES[id] ?? null } as never,
    ceiling
  );

  return { users, roles, userResolver, roleResolver };
};

const refusal = (code: string) => new ForbiddenException(code);

describe('Granting no more than one holds', () => {
  it('refuses to create a user with a role whose permissions the creator lacks', async () => {
    const { users, userResolver } = setup();

    await expect(
      userResolver.createUser({ roleIDs: ['admin'] } as never, staff)
    ).rejects.toEqual(refusal(GRANTS_PERMISSIONS_NOT_HELD));
    expect(users.createUser).not.toHaveBeenCalled();
  });

  it('refuses to hand an existing user a role whose permissions the editor lacks', async () => {
    const { users, userResolver } = setup();

    await expect(
      userResolver.updateUser(
        { id: 'colleague', roleIDs: ['staff', 'admin'] } as never,
        staff
      )
    ).rejects.toEqual(refusal(GRANTS_PERMISSIONS_NOT_HELD));
    expect(users.updateUser).not.toHaveBeenCalled();
  });

  it('lets a user be given roles within the permissions held', async () => {
    const { users, userResolver } = setup();

    await userResolver.createUser({ roleIDs: ['staff'] } as never, staff);
    await userResolver.updateUser(
      { id: 'reader', roleIDs: ['staff', 'stale'] } as never,
      staff
    );

    expect(users.createUser).toHaveBeenCalled();
    expect(users.updateUser).toHaveBeenCalled();
  });

  it('refuses to update without saying which user', async () => {
    const { users, userResolver } = setup();

    await expect(
      userResolver.updateUser({ roleIDs: ['admin'] } as never, admin)
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(users.updateUser).not.toHaveBeenCalled();
  });

  it('lets an admin grant any role', async () => {
    const { users, userResolver } = setup();

    await userResolver.updateUser(
      { id: 'colleague', roleIDs: ['admin'] } as never,
      admin
    );

    expect(users.updateUser).toHaveBeenCalled();
  });

  it('judges an api key by its scopes', async () => {
    const { userResolver } = setup();
    const apiKey = {
      type: AuthSessionType.ApiToken,
      permissions: [CanCreateUser.id],
    } as ApiTokenSession;

    await expect(
      userResolver.createUser({ roleIDs: ['staff'] } as never, apiKey)
    ).rejects.toEqual(refusal(GRANTS_PERMISSIONS_NOT_HELD));
  });

  it('refuses to create or widen a role beyond the permissions held', async () => {
    const { roles, roleResolver } = setup();
    const wider = [...STAFF_PERMISSIONS, 'CAN_UPDATE_SETTINGS'];

    await expect(
      roleResolver.createUserRole({ permissionIDs: wider } as never, staff)
    ).rejects.toEqual(refusal(GRANTS_PERMISSIONS_NOT_HELD));
    await expect(
      roleResolver.updateUserRole(
        { id: 'reader', permissionIDs: wider } as never,
        staff
      )
    ).rejects.toEqual(refusal(GRANTS_PERMISSIONS_NOT_HELD));
    expect(roles.createUserRole).not.toHaveBeenCalled();
    expect(roles.updateUserRole).not.toHaveBeenCalled();
  });

  it('lets a role be made with the permissions held', async () => {
    const { roles, roleResolver } = setup();

    await roleResolver.createUserRole(
      { permissionIDs: [CanGetUsers.id, 'CAN_DO_SOMETHING_REMOVED'] } as never,
      staff
    );

    expect(roles.createUserRole).toHaveBeenCalled();
  });
});

describe('Touching no one who holds more', () => {
  it.each([
    [
      'updateUser',
      (r: UserResolver) => r.updateUser({ id: 'boss' } as never, staff),
    ],
    ['resetPassword', (r: UserResolver) => r.resetPassword('boss', staff, 'x')],
    ['deleteUser', (r: UserResolver) => r.deleteUser('boss', staff)],
  ] as const)(
    '%s refuses an account holding permissions the editor lacks',
    async (method, call) => {
      const { users, userResolver } = setup();

      await expect(call(userResolver)).rejects.toEqual(
        refusal(HOLDS_PERMISSIONS_NOT_HELD)
      );
      expect(users[method]).not.toHaveBeenCalled();
    }
  );

  it('lets an account with the same or fewer permissions be changed', async () => {
    const { users, userResolver } = setup();

    await userResolver.updateUser(
      { id: 'colleague', name: 'x' } as never,
      staff
    );
    await userResolver.resetPassword('reader', staff, 'x');
    await userResolver.deleteUser('reader', staff);

    expect(users.updateUser).toHaveBeenCalled();
    expect(users.resetPassword).toHaveBeenCalled();
    expect(users.deleteUser).toHaveBeenCalled();
  });

  it('refuses to change or delete a role holding permissions the editor lacks', async () => {
    const { roles, roleResolver } = setup();

    await expect(
      roleResolver.updateUserRole({ id: 'admin', name: 'x' } as never, staff)
    ).rejects.toEqual(refusal(HOLDS_PERMISSIONS_NOT_HELD));
    await expect(roleResolver.deleteUserRole('admin', staff)).rejects.toEqual(
      refusal(HOLDS_PERMISSIONS_NOT_HELD)
    );
    expect(roles.updateUserRole).not.toHaveBeenCalled();
    expect(roles.deleteUserRole).not.toHaveBeenCalled();
  });

  it('lets an admin change and delete any role', async () => {
    const { roles, roleResolver } = setup();

    await roleResolver.updateUserRole(
      { id: 'staff', name: 'x' } as never,
      admin
    );
    await roleResolver.deleteUserRole('staff', admin);

    expect(roles.updateUserRole).toHaveBeenCalled();
    expect(roles.deleteUserRole).toHaveBeenCalled();
  });
});
