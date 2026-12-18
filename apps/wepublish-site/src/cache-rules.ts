export const ISR_60 = 'public, max-age=59, s-maxage=59, stale-if-error=86400';

export const NO_STORE = 'no-store';

// A literal, not the tanstack barrel's ERROR_CACHE_CONTROL: start.ts is in the client graph.
export const ERROR_NO_STORE = 'private, no-store, max-age=0';

// Next prefixed the next.config.js header sources with its locales, so these match below one too; /login and /mitmachen only exactly.
const CACHE_RULES: Array<[RegExp, string]> = [
  [/^(\/(de|fr|default))?\/profile(\/|$)/i, NO_STORE],
  [/^(\/(de|fr|default))?\/mitmachen$/i, NO_STORE],
  [/^(\/(de|fr|default))?\/login$/i, NO_STORE],
  [/^(\/(de|fr|default))?\/api(\/|$)/i, NO_STORE],
  [/^\/_serverFn(\/|$)/, NO_STORE],
  [/^\/_build\//, 'public, max-age=31536000, immutable'],
];

export const cacheControlFor = (pathname: string) =>
  CACHE_RULES.find(([pattern]) => pattern.test(pathname))?.[1] ?? ISR_60;

export const responseCacheControl = (
  pathname: string,
  status: number,
  current: string | null
) => {
  if (status >= 400) {
    return ERROR_NO_STORE;
  }

  return current ?? cacheControlFor(pathname);
};
