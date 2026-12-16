type Redirect = { location: string; status: 307 | 308 };

// babanews' next.config.js had no redirects of its own: this is the shared one.
const RULES: Array<[RegExp, string, 307 | 308]> = [
  [/^\/profile\/subscription$/i, '/profile', 308],
];

export const resolveRedirect = (
  pathname: string,
  search: string
): Redirect | null => {
  const canonical = pathname.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');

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
