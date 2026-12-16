type Status = 307 | 308;

type Redirect = { location: string; status: Status };

type Rule = [
  pattern: RegExp,
  destination: string,
  status: Status,
  when?: (search: URLSearchParams) => boolean,
];

// Next's `has: [{type: 'query', key: 'jwt'}]` only matched a non-empty value.
const hasJwt = (search: URLSearchParams) => !!search.get('jwt');

export const REDIRECT_RULES: Rule[] = [
  [/^\/profile\/subscription$/i, '/profile', 308],
  [/^\/home$/i, '/', 307],
  [/^\/a\/((?!tag|id).*)\/([^/]+)$/i, '/a/$2', 307],
  [/^\/tag\/([^/]+)$/i, '/a/tag/$1', 307],
  [/^\/profile\/dashboard$/i, '/login', 307, hasJwt],
  [/^\/profile\/dashboard$/i, '/profile', 307],
  [/^\/member-uebersicht$/i, '/mitmachen', 307],
  [/^\/goenner-uebersicht$/i, '/mitmachen', 307],
  [/^\/spende$/i, '/mitmachen', 307],
  [/^\/unterstuetzen$/i, '/mitmachen', 307],
];

export const resolveRedirect = (
  pathname: string,
  search: string
): Redirect | null => {
  const canonical = pathname.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');

  if (canonical !== pathname) {
    return { location: canonical + search, status: 308 };
  }

  const params = new URLSearchParams(search);

  for (const [pattern, destination, status, when] of REDIRECT_RULES) {
    if (pattern.test(pathname) && (!when || when(params))) {
      return {
        location: pathname.replace(pattern, destination) + search,
        status,
      };
    }
  }

  return null;
};
