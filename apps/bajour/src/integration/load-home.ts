import { createServerFn } from '@tanstack/react-start';
import { getPageShell } from '@wepublish/utils/website';
import { runContentQueries } from '@wepublish/utils/website/tanstack/server';
import {
  CommentListDocument,
  CommentSort,
  HotAndTrendingDocument,
  PageDocument,
  PageQuery,
  SortOrder,
} from '@wepublish/website/api';

import { frageDesTagesItemId } from './frage-des-tages-item';

export const HOME_SLUG = 'home';

// pages/index.tsx's getStaticProps; navigation, peer profile and settings come from the root loader.
export const loadHome = createServerFn({ method: 'GET' }).handler(async () => {
  let shell: ReturnType<typeof getPageShell> | undefined;
  let missing = false;

  const apollo = await runContentQueries(async client => {
    const [page] = await Promise.all([
      client.query<PageQuery>({
        query: PageDocument,
        variables: { slug: HOME_SLUG },
      }),
      client.query({ query: HotAndTrendingDocument, variables: { take: 4 } }),
    ]);

    const itemId = frageDesTagesItemId(page.data?.page);

    if (itemId) {
      await client.query({
        query: CommentListDocument,
        variables: {
          sort: CommentSort.Rating,
          order: SortOrder.Descending,
          itemId,
        },
      });
    }

    shell = getPageShell(page.data?.page);
    missing = !page.data?.page;

    return page;
  });

  return { apollo, shell, missing };
});
