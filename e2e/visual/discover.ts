// Records which pages of a tenant the @visual scenarios compare:
//
//   pnpm tsx e2e/visual/discover.ts tsri --environment production
//   pnpm tsx e2e/visual/discover.ts tsri --base-url http://localhost:4299
//
// The homepage's header, navigation and footer links, the API's navigations,
// and the first 10 articles on the homepage go to e2e/visual/urls/<app>.json
// (committed). See "Visual regression" in e2e/README.md.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { resolveTarget } from '../support/targets';
import { blockThirdPartiesArg } from '../support/third-party';
import {
  articlePaths,
  internalPaths,
  NavigationLink,
  navigationLinkPath,
  RecordedPage,
  RecordedPages,
  urlsFile,
} from '../support/visual';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    environment: { type: 'string' },
    'base-url': { type: 'string' },
  },
});
const [app] = positionals;

if (!app) {
  console.error(
    'usage: pnpm tsx e2e/visual/discover.ts <app> [--environment production|staging|local] [--base-url <url>]'
  );
  process.exit(1);
}

const target = resolveTarget({
  ...process.env,
  E2E_APP: app,
  ...(values.environment && { E2E_ENV: values.environment }),
  ...(values['base-url'] && { BASE_URL: values['base-url'] }),
});
const base = target.websiteUrl;

const gql = async <T>(query: string, variables?: Record<string, unknown>) => {
  const response = await fetch(`${target.apiUrl}/v1`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const body = (await response.json()) as { data?: T; errors?: { message: string }[] };

  if (!response.ok || body.errors?.length || !body.data) {
    throw new Error(
      `GraphQL request failed: HTTP ${response.status} ${body.errors?.map(e => e.message).join('; ') ?? ''}`
    );
  }

  return body.data;
};

const navigationLinks = () =>
  gql<{ navigations: { links: NavigationLink[] }[] }>(`{
    navigations {
      links {
        __typename
        ... on PageNavigationLink { page { url } }
        ... on ArticleNavigationLink { article { url } }
        ... on ExternalNavigationLink { url }
      }
    }
  }`).then(({ navigations }) => navigations.flatMap(({ links }) => links));

const latestArticleSlugs = () =>
  gql<{ articles: { nodes: { slug: string }[] } }>(
    `{ articles(take: 10, sort: PublishedAt, order: Descending) { nodes { slug } } }`
  ).then(({ articles }) => articles.nodes.map(({ slug }) => slug));

const articleId = (slug: string) =>
  gql<{ article: { id: string } }>(
    `query ($slug: String) { article(slug: $slug) { id } }`,
    { slug }
  ).then(({ article }) => article.id);

const discover = async () => {
  console.log(`[visual] discovering ${app} at ${base} (api ${target.apiUrl})`);

  const browser = await chromium.launch({ args: [blockThirdPartiesArg] });
  const page = await browser.newPage();
  const hrefsOf = (selector: string) =>
    page.locator(selector).evaluateAll(anchors =>
      anchors.map(anchor => anchor.getAttribute('href') ?? '')
    );

  await page.goto(base);
  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);

  const navHrefs = await hrefsOf(
    'header a, nav a, footer a, [role=navigation] a, [role=menu] a'
  );
  const allHrefs = await hrefsOf('a[href]');

  await browser.close();

  const nav = internalPaths(
    [
      ...navHrefs,
      ...(await navigationLinks())
        .map(link => navigationLinkPath(link, base))
        .filter((path): path is string => !!path),
    ],
    base
  ).filter(path => path !== '/');

  const seen = new Set(['/', ...nav]);
  const unseen = (paths: string[]) => paths.filter(path => !seen.has(path));
  const fromHomepage = articlePaths(unseen(internalPaths(allHrefs, base)), 10);
  const fromApi =
    fromHomepage.length < 10 ?
      unseen((await latestArticleSlugs()).map(slug => `/a/${slug}`))
    : [];
  const articles = articlePaths([...fromHomepage, ...fromApi], 10);

  const pages: RecordedPage[] = [
    { path: '/', kind: 'home' },
    ...nav.map(path => ({ path, kind: 'nav' as const })),
    ...articles.map(path => ({ path, kind: 'article' as const })),
  ];

  // hauptstadt's article page hides the content (shows the paywall) when
  // ?articleId matches the article, so both variants get compared.
  if (app === 'hauptstadt') {
    for (const path of articles) {
      const id = await articleId(path.slice('/a/'.length));

      pages.push({ path: `${path}?articleId=${id}`, kind: 'article-id' });
    }
  }

  const recorded: RecordedPages = {
    app,
    source: base,
    discoveredAt: new Date().toISOString(),
    pages,
  };
  const file = urlsFile(app);

  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(recorded, null, 2)}\n`);

  console.log(
    `[visual] ${file}: ${nav.length} nav, ${articles.length} articles, ${pages.length} pages`
  );
};

discover().catch(error => {
  console.error(error);
  process.exit(1);
});
