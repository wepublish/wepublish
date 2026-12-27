import { ForbiddenException } from '@nestjs/common';
import { SIGNED_IN_AS_SOMEONE_ELSE } from '@wepublish/permissions';
import { AuthSession, AuthSessionType } from './auth-session';

export class ImpersonatingError extends ForbiddenException {
  constructor() {
    super(SIGNED_IN_AS_SOMEONE_ELSE);
  }
}

export function assertNotImpersonating(
  session: AuthSession | null | undefined
) {
  if (session?.type === AuthSessionType.User && session.impersonatedBy) {
    throw new ImpersonatingError();
  }
}
