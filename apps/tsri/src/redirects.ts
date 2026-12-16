type Redirect = { location: string; status: 307 | 308 };

const RULES: Array<[RegExp, string, 307 | 308]> = [
  [/^\/profile\/subscription$/i, '/profile', 308],
  [/^\/a\/((?!tag|preview|id).*)\/([^/]+)$/i, '/a/$2', 307],
  [/^\/zh\/rubrik\/([^/]+)$/i, '/a/tag/$1', 307],
  [/^\/redaktion$/i, '/author', 307],
  [/^\/agenda$/i, '/event', 307],
  [/^\/account\/(profile|subscriptions)$/i, '/profile', 307],
  [
    /^\/fluchtmigration-cricket$/i,
    '/a/schnuppertraining-cricket-der-populaerste-sport-afghanistans',
    307,
  ],
  [
    /^\/fluchtmigration-podium-arbeitsmarkt$/i,
    '/a/podium-wie-zugaenglich-ist-unser-arbeitsmarkt',
    307,
  ],
  [
    /^\/fluchtmigration-mitmachmarkt$/i,
    '/a/mitmachmarkt-wo-kann-ich-mich-engagieren',
    307,
  ],
  [/^\/tipp$/i, '/a/crowdfunding-tsueritipp', 307],
  [/^\/wohnen2025$/i, '/a/save-the-date-fokus-wohnen-2025', 307],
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
