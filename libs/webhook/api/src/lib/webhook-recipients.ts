import { PrismaClient } from '@prisma/client';
import {
  addPredefinedPermissions,
  permissionsOf,
} from '@wepublish/permissions/api';

export type WebhookRecipient = { id: string; email: string };

/**
 * The active users who hold a permission through one of their roles; with
 * `ids`, only those among them. Who may be told about an endpoint, and who
 * is still told, are both answered here.
 */
export async function activeUsersWhoMay(
  prisma: PrismaClient,
  permissionId: string,
  ids?: string[]
): Promise<WebhookRecipient[]> {
  const roleIds = (await prisma.userRole.findMany())
    .map(addPredefinedPermissions)
    .filter(role => permissionsOf({ roles: [role] }).includes(permissionId))
    .map(({ id }) => id);

  return prisma.user.findMany({
    where: {
      active: true,
      roleIDs: { hasSome: roleIds },
      ...(ids ? { id: { in: ids } } : {}),
    },
    select: { id: true, email: true },
    orderBy: { id: 'asc' },
  });
}
