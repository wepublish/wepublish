import { revalidateFor } from '../lib/revalidate-for';
import { isNotFoundError } from './prefetch';

/**
 * What `next.config.js#headers()` sends for every Next page, byte for byte.
 * Browsers and Cloudflare see exactly this on a TanStack tenant too.
 */
export const CONTENT_CACHE_CONTROL =
  'public, max-age=59, s-maxage=59, stale-if-error=86400';

/**
 * What Next sent for every 404 and 5xx (`lib/sentry/error-no-store.ts`). A
 * content loader has to send it itself: its headers land on the response
 * after the app's request middleware ran, so the middleware's error rule
 * never reaches a page the API answered 404 for.
 */
export const ERROR_CACHE_CONTROL = 'private, no-store, max-age=0';

/**
 * The page cache's own revalidation window, in seconds. Internal: `withPageCache`
 * reads it and strips it before the response leaves the server.
 */
export const PAGE_CACHE_REVALIDATE = 'x-page-cache-revalidate';

/** What Next's `notFound: true` + `revalidate: 1` amounted to. */
export const ERROR_CACHE_HEADERS: Record<string, string> = {
  'cache-control': ERROR_CACHE_CONTROL,
  [PAGE_CACHE_REVALIDATE]: '1',
};

/**
 * The headers a content response carries, derived per page the way
 * `getStaticProps` derived `revalidate`.
 *
 * Next kept those two apart: `revalidate` drove ISR, while `next.config.js`
 * sent a flat 59 s `cache-control` to the browser and the CDN regardless. The
 * same split here: `withPageCache` stores against `PAGE_CACHE_REVALIDATE`,
 * and everything outside the server only ever sees `CONTENT_CACHE_CONTROL`.
 * Putting the window into `s-maxage` instead let Cloudflare keep a static
 * article for an hour, where a publish never reaches it.
 *
 * `revalidateFor` sees the content: an hour for a static page, a minute when
 * a live block, an API error or missing content means the page may change
 * under us, and sooner still when a block is scheduled to appear or
 * disappear.
 *
 * It throws on a server error with no content, and that throw is left to fail
 * the loader: the route answers 500, which the start.ts error rule makes
 * `private, no-store`, like Next's. Neither the page cache nor Cloudflare keeps
 * it, so a stale entry and `stale-if-error` keep serving the last good page.
 */
export const contentCacheHeaders = (
  content: unknown,
  errors?: unknown
): Record<string, string> => {
  if (isNotFoundError(errors)) {
    return ERROR_CACHE_HEADERS;
  }

  return {
    'cache-control': CONTENT_CACHE_CONTROL,
    [PAGE_CACHE_REVALIDATE]: String(revalidateFor(content, errors)),
  };
};
