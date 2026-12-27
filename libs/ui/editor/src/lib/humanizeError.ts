import { CombinedGraphQLErrors, ServerError } from '@apollo/client';
import {
  GRANTS_PERMISSIONS_NOT_HELD,
  HOLDS_PERMISSIONS_NOT_HELD,
  SIGNED_IN_AS_SOMEONE_ELSE,
} from '@wepublish/permissions';
import i18next from 'i18next';

type Translate = (key: string, options?: Record<string, unknown>) => string;

const UNIQUE_CONSTRAINT = /Unique constraint failed on the fields: \(`([^`]+)`/;
const FOREIGN_KEY_CONSTRAINT = /Foreign key constraint/i;
const SERVER_INTERNALS =
  /Invalid `[^`]+` invocation|prisma|^internal server error$/i;
const NETWORK_FAILURE = /Failed to fetch|NetworkError|Load failed/i;
const ACCESS_DENIED_CODES = ['FORBIDDEN', 'UNAUTHENTICATED'];
const ACCESS_DENIED_STATUS = [401, 403];
const REFUSAL_REASONS: Record<string, string> = {
  [GRANTS_PERMISSIONS_NOT_HELD]: 'errors.grantsPermissionsNotHeld',
  [HOLDS_PERMISSIONS_NOT_HELD]: 'errors.holdsPermissionsNotHeld',
  [SIGNED_IN_AS_SOMEONE_ELSE]: 'errors.signedInAsSomeoneElse',
};

const defaultTranslate: Translate = (key, options) => i18next.t(key, options);

function explain(message: string, t: Translate) {
  const text = message.trim();
  const unique = text.match(UNIQUE_CONSTRAINT);

  if (unique) {
    return unique[1] === 'email' ?
        t('errors.uniqueEmail')
      : t('errors.uniqueField', { field: unique[1] });
  }

  if (FOREIGN_KEY_CONSTRAINT.test(text)) {
    return t('errors.inUse');
  }

  if (SERVER_INTERNALS.test(text)) {
    return t('errors.unexpected');
  }

  if (/Forbidden resource/i.test(text)) {
    return t('errors.forbidden');
  }

  if (NETWORK_FAILURE.test(text)) {
    return t('errors.network');
  }

  return text || t('errors.unexpected');
}

export function humanizeError(
  error: unknown,
  t: Translate = defaultTranslate
): string {
  if (CombinedGraphQLErrors.is(error)) {
    const [first] = error.errors;
    const reason = first && REFUSAL_REASONS[first.message];

    if (reason) {
      return t(reason);
    }

    if (first && ACCESS_DENIED_CODES.includes(String(first.extensions?.code))) {
      return t('errors.forbidden');
    }

    return explain(first?.message ?? error.message, t);
  }

  if (ServerError.is(error)) {
    return ACCESS_DENIED_STATUS.includes(error.statusCode) ?
        t('errors.forbidden')
      : t('errors.unexpected');
  }

  if (error instanceof Error) {
    return explain(error.message, t);
  }

  if (typeof error === 'string') {
    return explain(error, t);
  }

  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return explain(error.message, t);
  }

  return t('errors.unexpected');
}
