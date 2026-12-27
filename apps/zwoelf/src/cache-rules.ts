export const ISR_60 = 'public, max-age=59, s-maxage=59, stale-if-error=86400';

export const NO_STORE = 'no-store';

// A literal, not the tanstack barrel's ERROR_CACHE_CONTROL: start.ts is in the client graph.
export const ERROR_NO_STORE = 'private, no-store, max-age=0';

// Case-insensitive like Next's headers(); /search was ISR on Next.
const CACHE_RULES: Array<[RegExp, string]> = [
  [/^\/profile(\/|$)/i, NO_STORE],
  [/^\/mitmachen(\/|$)/i, NO_STORE],
  [/^\/(login|confirm-email|welcome)(\/|$)/i, NO_STORE],
  [/^\/code\//i, NO_STORE],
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
