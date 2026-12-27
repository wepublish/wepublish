import { createServerFn } from '@tanstack/react-start';
import {
  articlesPerPage,
  authorArticlesPerPage,
  eventOverviewVariables,
} from '@wepublish/tenant/wepublish-site';
import { getPageShell, WebsiteShell } from '@wepublish/utils/website';
import {
  isNotFoundError,
  pageCacheResult,
  prefetchArticle,
} from '@wepublish/utils/website/tanstack';
import { runContentQueries } from '@wepublish/utils/website/tanstack/server';
import {
  AuthorDocument,
  AuthorListDocument,
  AuthorSort,
  EventListDocument,
  PageDocument,
  SortOrder,
} from '@wepublish/website/api';

import { prefetchLanguageArticles } from '../language-articles';

type LanguagePage = { locale: string; page: number };

// The whole team on one page
export const teamVariables = {
  sort: AuthorSort.Name,
  order: SortOrder.Ascending,
  take: 100,
  skip: 0,
  filter: {
    hideOnTeam: false,
  },
};

// Only the article: the we.publish article page shows no related articles or comments.
export const loadArticle = createServerFn({ method: 'GET' })
  .validator((data: { slug?: string; id?: string }) => data)
  .handler(async ({ data }) => {
    let notFound = false;
    let missing = false;

    const apollo = await runContentQueries(async client => {
      const article = await prefetchArticle(client, data);

      notFound = isNotFoundError(article.error);
      missing = !article.data?.article;

      return article;
    });

    return { apollo, notFound, missing };
  });

export const loadHome = createServerFn({ method: 'GET' })
  .validator((data: { slug: string }) => data)
  .handler(async ({ data }) => {
    let missing = false;
    let shell: WebsiteShell | undefined;

    const apollo = await runContentQueries(async client => {
      const page = await client.query({ query: PageDocument, variables: data });

      missing = !page.data?.page;
      shell = getPageShell(page.data?.page);

      return pageCacheResult(page, {});
    });

    return { apollo, missing, shell };
  });

export const loadArticleOverview = createServerFn({ method: 'GET' })
  .validator((data: LanguagePage) => data)
  .handler(async ({ data: { locale, page } }) => ({
    apollo: await runContentQueries(client =>
      prefetchLanguageArticles(client, {
        locale,
        page,
        perPage: articlesPerPage,
      })
    ),
  }));

export const loadAuthor = createServerFn({ method: 'GET' })
  .validator((data: LanguagePage & { slug: string }) => data)
  .handler(async ({ data: { slug, locale, page } }) => {
    let notFound = false;

    const apollo = await runContentQueries(async client => {
      const author = await client.query({
        query: AuthorDocument,
        variables: { slug },
      });

      notFound = isNotFoundError(author.error);

      if (author.data?.author?.id) {
        await prefetchLanguageArticles(client, {
          locale,
          page,
          perPage: authorArticlesPerPage,
          authorId: author.data.author.id,
        });
      }

      return author;
    });

    return { apollo, notFound };
  });

export const loadTeam = createServerFn({ method: 'GET' }).handler(async () => ({
  apollo: await runContentQueries(client =>
    client.query({ query: AuthorListDocument, variables: teamVariables })
  ),
}));

export const loadEventOverview = createServerFn({ method: 'GET' })
  .validator((data: { page: number }) => data)
  .handler(async ({ data: { page } }) => {
    const variables = eventOverviewVariables(new Date(), page);

    return {
      apollo: await runContentQueries(async client => {
        await Promise.all([
          client.query({
            query: EventListDocument,
            variables: variables.upcoming,
          }),
          client.query({ query: EventListDocument, variables: variables.past }),
        ]);
      }),
    };
  });
