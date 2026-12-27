import { createServerFn } from '@tanstack/react-start';
import { PageDocument, PageQuery } from '@wepublish/website/api';

import { getPageShell, WebsiteShell } from '../../lib/website-shell';
import { runContentQueries } from '../ssr';
import { isNotFoundError } from '../prefetch';

export type PageIdentifier = { slug?: string; id?: string };

type PageResult = { data?: unknown; error?: unknown };

// pages/index.tsx never answered notFound: a home page the CMS lacks kept the page window, not a 404's no-store.
export const pageCacheResult = (
  page: PageResult,
  { slug, id }: PageIdentifier
): PageResult =>
  !slug && !id && isNotFoundError(page.error) ? { data: page.data } : page;

/**
 * The server-side half of every CMS page route's loader — home, `/[slug]` and
 * `/id/[id]`. See `runContentQueries` for why content goes through a server
 * function rather than querying the router's client directly.
 */
export const loadPage = createServerFn({ method: 'GET' })
  .validator((data: PageIdentifier) => data)
  .handler(async ({ data }) => {
    let notFound = false;
    let missing = false;
    let shell: WebsiteShell | undefined;

    const apollo = await runContentQueries(async client => {
      const page = await client.query<PageQuery>({
        query: PageDocument,
        variables: data,
      });

      notFound = isNotFoundError(page.error);
      missing = !page.data?.page;
      shell = getPageShell(page.data?.page);

      return pageCacheResult(page, data);
    });

    return { apollo, notFound, missing, shell };
  });
