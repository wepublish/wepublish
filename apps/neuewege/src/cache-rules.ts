export const ISR_60 = 'public, max-age=59, s-maxage=59, stale-if-error=86400';

export const NO_STORE = 'no-store';

// A literal, not the tanstack barrel's ERROR_CACHE_CONTROL: start.ts is in the client graph.
export const ERROR_NO_STORE = 'private, no-store, max-age=0';

const CACHE_RULES: Array<[RegExp, string]> = [
  [/^\/profile(\/|$)/, NO_STORE],
  [/^\/mitmachen(\/|$)/, NO_STORE],
  [/^\/(login|signup|confirm-email)(\/|$)/, NO_STORE],
  [/^\/p(\/|$)/, NO_STORE],
  [/^\/search(\/|$)/, NO_STORE],
  [/^\/_serverFn(\/|$)/, NO_STORE],
  [/^\/_build\//, 'public, max-age=31536000, immutable'],
];

// The router matches the decoded path, so /%70rofile renders /profile and must get its rule.
const decodeAscii = (pathname: string) =>
  pathname.replace(/%[0-7][0-9a-f]/gi, escaped =>
    String.fromCharCode(parseInt(escaped.slice(1), 16))
  );

export const cacheControlFor = (pathname: string) =>
  CACHE_RULES.find(([pattern]) => pattern.test(decodeAscii(pathname)))?.[1] ??
  ISR_60;

export const responseCacheControl = (
  pathname: string,
  status: number,
  current: string | null
) => {
  if (status >= 400) {
    return ERROR_NO_STORE;
  }

  if (status >= 300) {
    return current;
  }

  return current ?? cacheControlFor(pathname);
};
