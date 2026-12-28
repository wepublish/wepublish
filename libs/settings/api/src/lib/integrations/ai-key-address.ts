import { trimTrailingSlashes } from '@wepublish/utils/api';

const normalized = (url: string | null | undefined) =>
  trimTrailingSlashes(url?.trim() ?? '');

/**
 * A stored key only goes to the address it was saved for. Otherwise anybody who
 * may edit an integration could have it sent to a server of their own. An empty
 * address is the one of the service itself, which needs no new key.
 */
export const needsKeyAgain = (
  stored: { apiKey: string | null; url: string | null },
  url: string | null | undefined
): boolean =>
  !!stored.apiKey &&
  !!normalized(url) &&
  normalized(url) !== normalized(stored.url);
