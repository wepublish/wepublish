import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type RecordedPage = {
  path: string;
  kind: 'home' | 'nav' | 'article' | 'article-id';
};

export type RecordedPages = {
  app: string;
  source: string;
  discoveredAt: string;
  pages: RecordedPage[];
  mask?: string[];
  waitMs?: number;
  pinRandom?: boolean;
  sessionStorage?: Record<string, string>;
  style?: string;
};

export type NavigationLink =
  | { __typename: 'ArticleNavigationLink'; article?: { url: string } | null }
  | { __typename: 'PageNavigationLink'; page?: { url: string } | null }
  | { __typename: 'ExternalNavigationLink'; url?: string | null };

// The burger: most navbars say "Menu", wepublish-site's says "Menü öffnen".
export const menuToggle = 'button[aria-label="Menu" i], button[aria-label="Menü öffnen" i]';

export const urlsFile = (app: string) =>
  join(__dirname, '..', 'visual', 'urls', `${app}.json`);

const ignoredPaths = [
  /^\/api(\/|$)/,
  /(^|[/.-])(rss|atom|sitemap|feed)([/.-]|$)/,
  /\.(xml|json)$/,
  /^\/(login|signup|profile)(\/|$)/,
];

const pathOf = (url: URL) => url.pathname.replace(/\/+$/, '') || '/';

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

export const internalPaths = (hrefs: string[], base: string) => [
  ...new Set(
    hrefs
      .map(href => normalisePath(href, base))
      .filter((path): path is string => !!path)
  ),
];

const isArticlePath = (path: string) => /^\/a\/(?!tag\/|id\/)/.test(path);

export const articlePaths = (paths: string[], count: number) =>
  [...new Set(paths.filter(isArticlePath))].slice(0, count);

export function navigationLinkPath(link: NavigationLink, base: string) {
  switch (link.__typename) {
    case 'ArticleNavigationLink':
      return link.article ? normalisePath(new URL(link.article.url, base).pathname, base) : undefined;
    case 'PageNavigationLink':
      return link.page ? normalisePath(new URL(link.page.url, base).pathname, base) : undefined;
    case 'ExternalNavigationLink':
      return link.url ? normalisePath(link.url, base) : undefined;
  }
}

export function screenshotName(app: string, width: number, path: string) {
  const slug = path
    .replace(/^\//, '')
    .replace(/[/?&]/g, '--')
    .replace(/=/g, '-')
    .replace(/[^A-Za-z0-9._-]/g, '-');

  return [app, String(width), `${slug || 'home'}.png`];
}

export function stylePath(style: string | undefined) {
  if (!style) {
    return undefined;
  }

  const file = join(
    tmpdir(),
    `e2e-visual-${createHash('sha1').update(style).digest('hex')}.css`
  );

  writeFileSync(file, style);

  return [file];
}
