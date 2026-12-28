import { ForbiddenException } from '@nestjs/common';
import type { AuthSession } from '@wepublish/authentication/api';
import { CanGetArticle } from '@wepublish/permissions';
import { hasPermission, permissionsOf } from '@wepublish/permissions/api';

export const canReadArticles = (session: AuthSession | null | undefined) =>
  !!session && hasPermission(CanGetArticle, permissionsOf(session));

export const assertCanReadArticles = (session: AuthSession) => {
  if (!canReadArticles(session)) {
    throw new ForbiddenException(
      'The editorial assistant needs your permission to read articles.'
    );
  }
};
