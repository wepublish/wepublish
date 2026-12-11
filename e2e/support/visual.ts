import { join } from 'node:path';

/**
 * Helpers of the visual-regression harness (`@visual`): which pages of a
 * tenant get compared (`e2e/visual/discover.ts` records them into
 * `e2e/visual/urls/<app>.json`) and how their screenshots are named. See
 * "Visual regression" in e2e/README.md.
 */

export type RecordedPage = {
  path: string;
  kind: 'home' | 'nav' | 'article' | 'article-id';
};

export type RecordedPages = {
  app: string;
  source: string;
  discoveredAt: string;
  pages: RecordedPage[];
};

export type NavigationLink =
  | { __typename: 'ArticleNavigationLink'; article?: { url: string } | null }
  | { __typename: 'PageNavigationLink'; page?: { url: string } | null }
  | { __typename: 'ExternalNavigationLink'; url?: string | null };

/** The committed list of pages compared for `app`: the contract of a comparison. */
export const urlsFile = (app: string) =>
  join(__dirname, '..', 'visual', 'urls', `${app}.json`);

const ignoredPaths = [
  /^\/api(\/|$)/,
  /(^|[/.-])(rss|atom|sitemap|feed)([/.-]|$)/,
  /\.(xml|json)$/,
  /^\/(login|signup|profile)(\/|$)/,
];

const pathOf = (url: URL) => url.pathname.replace(/\/+$/, '') || '/';

/**
 * The path a link points at, if it is a page worth comparing: same origin as
 * `base`, without hash, query and trailing slash; no api routes, feeds or
 * account pages.
 */
export function normalisePath(href: string, base: string): string | undefined {
  let url: URL;

  try {
    url = new URL(href, base);
  } catch {
    return undefined;
  }

  if (!href || !/^https?:$/.test(url.protocol) || url.origin !== new URL(base).origin) {
    return undefined;
  }

  const path = pathOf(url);

  return ignoredPaths.some(pattern => pattern.test(path)) ? undefined : path;
}

/** Normalised, deduped, in the order given. */
export const internalPaths = (hrefs: string[], base: string) => [
  ...new Set(
    hrefs
      .map(href => normalisePath(href, base))
      .filter((path): path is string => !!path)
  ),
];

const isArticlePath = (path: string) => /^\/a\/(?!tag\/|id\/)/.test(path);

/** The first `count` distinct article paths (`/a/<slug>`, not tag or id routes). */
export const articlePaths = (paths: string[], count: number) =>
  [...new Set(paths.filter(isArticlePath))].slice(0, count);

/**
 * The path the website links a navigation entry to
 * (libs/navigation/website `navigationLinkToUrl`). Article and page URLs
 * come from the API with its own website origin, so only their path counts.
 */
export function navigationLinkPath(link: NavigationLink, base: string) {
  switch (link.__typename) {
    case 'ArticleNavigationLink':
      return link.article ? normalisePath(new URL(link.article.url).pathname, base) : undefined;
    case 'PageNavigationLink':
      return link.page ? normalisePath(new URL(link.page.url).pathname, base) : undefined;
    case 'ExternalNavigationLink':
      return link.url ? normalisePath(link.url, base) : undefined;
  }
}

/**
 * `<app>/<width>/<slug>.png` as path segments; the query string is part of the
 * slug. Segments, because toHaveScreenshot flattens the `/` of a string name.
 */
export function screenshotName(app: string, width: number, path: string) {
  const slug = path
    .replace(/^\//, '')
    .replace(/[/?&]/g, '--')
    .replace(/=/g, '-')
    .replace(/[^A-Za-z0-9._-]/g, '-');

  return [app, String(width), `${slug || 'home'}.png`];
}
