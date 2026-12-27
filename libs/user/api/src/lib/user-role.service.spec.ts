import { BadRequestException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { SessionCacheInvalidator } from '@wepublish/authentication/api';
import { UserRoleService } from './user-role.service';

type Role = { id: string; systemRole: boolean };

const setup = (...roles: Role[]) => {
  const find = (where: Partial<Role>) =>
    roles.find(
      role =>
        role.id === where.id &&
        (where.systemRole === undefined || role.systemRole === where.systemRole)
    );
  const notFound = new Error('No record was found for a delete.');
  const prisma = {
    userRole: {
      delete: vi.fn(async ({ where }: { where: Partial<Role> }) => {
        const role = find(where);

        if (!role) {
          throw notFound;
        }

        roles.splice(roles.indexOf(role), 1);

        return role;
      }),
      findFirst: vi.fn(
        async ({ where }: { where: Partial<Role> }) => find(where) ?? null
      ),
      findUnique: vi.fn(
        async ({ where }: { where: Partial<Role> }) => find(where) ?? null
      ),
    },
  };
  const sessionCache = { invalidate: vi.fn(async () => undefined) };

  return {
    roles,
    notFound,
    sessionCache,
    service: new UserRoleService(
      prisma as unknown as PrismaClient,
      sessionCache as unknown as SessionCacheInvalidator
    ),
  };
};

describe('UserRoleService.deleteUserRole', () => {
  it('refuses to delete a system role, so no admin loses their rights', async () => {
    const { service, roles, sessionCache } = setup({
      id: 'admin',
      systemRole: true,
    });

    await expect(service.deleteUserRole('admin')).rejects.toThrow(
      new BadRequestException('A system role cannot be deleted.')
    );
    expect(roles).toEqual([{ id: 'admin', systemRole: true }]);
    expect(sessionCache.invalidate).not.toHaveBeenCalled();
  });

  it('deletes a role someone created', async () => {
    const { service, roles, sessionCache } = setup({
      id: 'staff',
      systemRole: false,
    });

    await expect(service.deleteUserRole('staff')).resolves.toEqual({
      id: 'staff',
      systemRole: false,
    });
    expect(roles).toEqual([]);
    expect(sessionCache.invalidate).toHaveBeenCalled();
  });

  it('still reports a role that does not exist as such', async () => {
    const { service, notFound } = setup();

    await expect(service.deleteUserRole('gone')).rejects.toBe(notFound);
  });
});
