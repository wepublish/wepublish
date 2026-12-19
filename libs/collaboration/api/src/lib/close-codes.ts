export { COLLAB_PROTOCOL } from '@wepublish/permissions';

export const COLLAB_LEGACY_PROTOCOL = 'wepublish-collab';

export const CloseCode = {
  BadRequest: 4400,
  Unauthorized: 4401,
  Forbidden: 4403,
  NotFound: 4404,
  TooLarge: 4413,
  TooMany: 4429,
  InternalError: 1011,
  TryAgainLater: 1013,
} as const;
