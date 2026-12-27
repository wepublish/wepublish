import { redirectMap } from '../redirectMap';

type Redirect = { location: string; status: 301 | 302 | 307 | 308 };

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

export const ARCHIVE_ORIGIN = 'https://archiv2.onlinereports.ch';

const ARCHIVE_HOMEPAGE_TITLE =
  '<title>ONLINEREPORTS | News, Stories, Reportagen aus Basel, Nordwestschweiz</title>';

const LEGACY_PATH = /^\/[a-zA-Z0-9\-_/.+ :]+\.html$/;

const normalizePath = (pathname: string) => {
  const stack: string[] = [];

  for (const segment of pathname.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      stack.pop();
    } else {
      stack.push(segment);
    }
  }

  return '/' + stack.join('/');
};

/** The pre-2025 site's `*.html` URLs: the old proxy.ts, query string dropped as it did. */
export const resolveLegacyRedirect = async (
  pathname: string,
  fetchArchive: typeof fetch = fetch
): Promise<Redirect | null> => {
  if (!pathname.endsWith('html')) {
    return null;
  }

  if (normalizePath(pathname) !== pathname) {
    console.warn(
      `Path normalization changed path: ${pathname} -> ${normalizePath(pathname)}`
    );
    return null;
  }

  let decodedPathname: string;
  try {
    decodedPathname = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  if (/^\/https?:\/\//.test(decodedPathname)) {
    return null;
  }

  if (!LEGACY_PATH.test(decodedPathname)) {
    console.warn(`Invalid pathname pattern: ${pathname}`);
    return null;
  }

  const mapped = redirectMap.get(pathname.substring(1));

  if (mapped) {
    return { location: `/${mapped}`, status: 301 };
  }

  const archiveUrl = `${ARCHIVE_ORIGIN}${pathname}`;

  try {
    const response = await fetchArchive(archiveUrl, {
      signal: AbortSignal.timeout(10_000),
    });

    if (response.status === 404) {
      return null;
    }

    if (!(await response.text()).includes(ARCHIVE_HOMEPAGE_TITLE)) {
      return { location: archiveUrl, status: 302 };
    }
  } catch (error) {
    console.warn(`Error checking ${archiveUrl} :`, error);
  }

  return null;
};
