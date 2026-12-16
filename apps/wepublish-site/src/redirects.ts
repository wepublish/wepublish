import { referrerPolicyFor } from '@wepublish/utils/website/tanstack';

import { cacheControlFor } from './cache-rules';

type Redirect = { location: string; status: 307 | 308 };

// next.config.js#redirects(), all permanent, matched below the locale prefix as Next did.
const RULES: Array<[RegExp, string]> = [
  [/^\/profile\/subscription$/i, '/profile'],
  [/^\/home$/i, '/'],
  [/^\/das-projekt$/i, '/'],
];

const LOCALE_PREFIX = /^\/(default|de|fr)(?=\/|$)/i;

export const withoutLocale = (pathname: string) =>
  pathname.replace(LOCALE_PREFIX, '') || '/';

// What the matcher of proxy.ts left out, below the locale prefix.
const NOT_PROXIED =
  /^\/(api|_next|_serverFn|editor(?=\/|$)|favicon\.ico|deployed_version)|\./;

const isDocumentRequest = (headers: Headers) =>
  headers.get('sec-fetch-dest') === 'document' ||
  (headers.get('accept') ?? '').includes('text/html');

export const resolveRedirect = (
  pathname: string,
  search: string,
  headers: Headers
): Redirect | null => {
  const canonical = pathname.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');

  if (canonical !== pathname) {
    return { location: canonical + search, status: 308 };
  }

  const [, locale = 'default'] = LOCALE_PREFIX.exec(pathname) ?? [];
  const path = withoutLocale(pathname);
  const language = locale.toLowerCase() === 'default' ? '' : `/${locale}`;

  for (const [pattern, destination] of RULES) {
    if (pattern.test(path)) {
      const target = language && destination === '/' ? '' : destination;

      return { location: language + target + search, status: 308 };
    }
  }

  // proxy.ts: a browser without a language in the address gets the German page, without the query.
  if (isDocumentRequest(headers) && !language && !NOT_PROXIED.test(path)) {
    // Next's addLocale() skipped a /de the path already started with.
    const location =
      /^\/de(\/|$)/i.test(path) ? path : `/de${path === '/' ? '' : path}`;

    return { location, status: 307 };
  }

  return null;
};

// proxy.ts's redirect (307) left with next.config.js#headers() of its source, a redirects() one with neither.
export const redirectHeaders = (
  { location, status }: Redirect,
  pathname: string
): Record<string, string> => ({
  location,
  ...(status === 307 && {
    'cache-control': cacheControlFor(pathname),
    'referrer-policy': referrerPolicyFor(withoutLocale(pathname)),
  }),
});
