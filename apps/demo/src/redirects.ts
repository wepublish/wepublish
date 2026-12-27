type Redirect = { location: string; status: 307 | 308 };

// The shared next.config.js#redirects(); demo's own next.config.js added none.
const RULES: Array<[RegExp, string, 307 | 308]> = [
  [/^\/profile\/subscription$/i, '/profile', 308],
];

export const resolveRedirect = (
  pathname: string,
  search: string
): Redirect | null => {
  // Next collapses the runs of slashes in one 308 and drops a trailing slash on the next.
  const canonical =
    pathname.includes('//') ?
      pathname.replace(/\/{2,}/g, '/')
    : pathname.replace(/(.)\/$/, '$1');

  if (canonical !== pathname) {
    return { location: canonical + search, status: 308 };
  }

  for (const [pattern, destination, status] of RULES) {
    if (pattern.test(pathname)) {
      return {
        location: pathname.replace(pattern, destination) + search,
        status,
      };
    }
  }

  return null;
};
