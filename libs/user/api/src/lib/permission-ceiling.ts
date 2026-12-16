import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AuthSession } from '@wepublish/authentication/api';
import {
  GRANTS_PERMISSIONS_NOT_HELD,
  HOLDS_PERMISSIONS_NOT_HELD,
  permissionsNotHeld,
} from '@wepublish/permissions';
import {
  addPredefinedPermissions,
  permissionsOf,
} from '@wepublish/permissions/api';

@Injectable()
export class PermissionCeiling {
  constructor(private prisma: PrismaClient) {}

  assertMayGrantPermissions(session: AuthSession, permissionIDs?: string[]) {
    if (
      permissionsNotHeld(permissionIDs ?? [], permissionsOf(session)).length
    ) {
      throw new ForbiddenException(GRANTS_PERMISSIONS_NOT_HELD);
    }
  }

  async assertMayGrantRoles(session: AuthSession, roleIDs?: string[]) {
    this.assertMayGrantPermissions(
      session,
      await this.permissionsOfRoles(roleIDs ?? [])
    );
  }

  async assertOutranksUser(session: AuthSession, userId?: string) {
    const user =
      userId ?
        await this.prisma.user.findUnique({
          where: { id: userId },
          select: { roleIDs: true },
        })
      : null;

    await this.assertOutranks(session, user?.roleIDs ?? []);
  }

  async assertOutranksRole(session: AuthSession, roleId: string) {
    await this.assertOutranks(session, [roleId]);
  }

  private async assertOutranks(session: AuthSession, roleIDs: string[]) {
    const held = await this.permissionsOfRoles(roleIDs);

    if (permissionsNotHeld(held, permissionsOf(session)).length) {
      throw new ForbiddenException(HOLDS_PERMISSIONS_NOT_HELD);
    }
  }

  private async permissionsOfRoles(ids: string[]) {
    if (!ids.length) {
      return [];
    }

    const roles = await this.prisma.userRole.findMany({
      where: { id: { in: ids } },
    });

    return permissionsOf({ roles: roles.map(addPredefinedPermissions) });
  }
}
