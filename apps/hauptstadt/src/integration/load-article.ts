import { redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import {
  ApolloRouterContext,
  bailOutNotFound,
  isNotFoundError,
  mergeApolloCache,
  prefetchArticle,
  prefetchArticleExtras,
} from '@wepublish/utils/website/tanstack';
import { runContentQueries } from '@wepublish/utils/website/tanstack/server';
import {
  ArticleListDocument,
  ArticleSort,
  FullTagFragment,
  SortOrder,
  TagListDocument,
  TagType,
} from '@wepublish/website/api';

import {
  ArticlePageVariant,
  ArticleRedirect,
  articleRedirect,
  TAG_ARCHIVIERT,
  TAG_NACHTLEBEN,
} from '../archiviert';

type ArticleIdentifier = { slug?: string; id?: string };

export const loadArticle = createServerFn({ method: 'GET' })
  .validator(
    (data: ArticleIdentifier & { variant: ArticlePageVariant }) => data
  )
  .handler(async ({ data: { variant, ...identifier } }) => {
    let notFound = false;
    let redirectTo = null as ArticleRedirect | null;

    const apollo = await runContentQueries(async client => {
      const article = await prefetchArticle(client, identifier);

      notFound = isNotFoundError(article.error);
      redirectTo =
        notFound ? null : articleRedirect(variant, article.data?.article);

      if (!notFound && !redirectTo) {
        await prefetchArticleExtras(client, article.data?.article);
      }

      return article;
    });

    return { apollo, notFound, redirectTo };
  });

export const articleLoader = async (
  context: ApolloRouterContext,
  data: ArticleIdentifier & { variant: ArticlePageVariant }
) => {
  const { apollo, notFound, redirectTo } = await loadArticle({ data });

  mergeApolloCache(context.apolloClient, apollo);

  if (notFound) {
    await bailOutNotFound(context);
  }

  if (redirectTo) {
    throw redirect({
      href: redirectTo.href,
      statusCode: redirectTo.statusCode,
    });
  }
};

export const loadAusgangInBern = createServerFn({ method: 'GET' }).handler(
  async () => {
    let articleId = null as string | null;

    const apollo = await runContentQueries(async client => {
      const tagList = await client.query({
        query: TagListDocument,
        variables: {
          filter: {
            tags: [TAG_NACHTLEBEN, TAG_ARCHIVIERT],
            type: TagType.Article,
          },
        },
      });

      const tags: FullTagFragment[] = tagList.data?.tags?.nodes ?? [];
      const nachtlebenTag = tags.find(
        ({ tag }) => tag?.toLowerCase() === TAG_NACHTLEBEN
      );
      const archiviertTag = tags.find(
        ({ tag }) => tag?.toLowerCase() === TAG_ARCHIVIERT
      );

      if (nachtlebenTag) {
        const articleList = await client.query({
          query: ArticleListDocument,
          variables: {
            take: 1,
            sort: ArticleSort.PublishedAt,
            order: SortOrder.Descending,
            filter: {
              tags: [nachtlebenTag.id],
              ...(archiviertTag ? { tagsNotIn: [archiviertTag.id] } : {}),
            },
          },
        });

        articleId = articleList.data?.articles?.nodes?.[0]?.id ?? null;
      }

      if (articleId) {
        const article = await prefetchArticle(client, { id: articleId });

        if (article.data?.article) {
          await prefetchArticleExtras(client, article.data.article);
        } else {
          articleId = null;
        }
      }
    });

    return { apollo, articleId };
  }
);
