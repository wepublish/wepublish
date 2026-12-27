import { createServerFn } from '@tanstack/react-start';
import {
  ApolloRouterContext,
  bailOutNotFound,
  isNotFoundError,
  mergeApolloCache,
  prefetchArticle,
} from '@wepublish/utils/website/tanstack';
import { runContentQueries } from '@wepublish/utils/website/tanstack/server';
import {
  ArticleListDocument,
  BannerDocumentType,
  CommentListDocument,
  CommentSort,
  FullTagFragment,
  HotAndTrendingDocument,
  PrimaryBannerDocument,
  SortOrder,
} from '@wepublish/website/api';

import { RELATED_TAKE } from '../components/article-page';

type ArticleIdentifier = { slug?: string; id?: string };

// pages/a/[slug].tsx's getStaticProps; navigation, peer profile and settings come from the root loader.
export const loadBajourArticle = createServerFn({ method: 'GET' })
  .validator((data: ArticleIdentifier) => data)
  .handler(async ({ data }) => {
    let notFound = false;
    let missing = false;

    const apollo = await runContentQueries(async client => {
      const [article] = await Promise.all([
        prefetchArticle(client, data),
        client.query({ query: HotAndTrendingDocument, variables: { take: 4 } }),
      ]);

      notFound = isNotFoundError(article.error);

      const found = article.data?.article;
      missing = !found;

      if (!notFound && found) {
        await Promise.all([
          client.query({
            query: ArticleListDocument,
            variables: {
              filter: {
                tags: found.tags.map((tag: FullTagFragment) => tag.id),
              },
              take: RELATED_TAKE,
            },
          }),
          client.query({
            query: CommentListDocument,
            variables: {
              sort: CommentSort.Rating,
              order: SortOrder.Descending,
              itemId: found.id,
            },
          }),
          client.query({
            query: PrimaryBannerDocument,
            variables: {
              documentType: BannerDocumentType.Article,
              documentId: found.id,
              loggedIn: false,
              hasSubscription: false,
              hasPaywallBypass: false,
            },
          }),
        ]);
      }

      return article;
    });

    return { apollo, notFound, missing };
  });

export const bajourArticleLoader =
  (by: keyof ArticleIdentifier) =>
  async ({
    context,
    params,
  }: {
    context: ApolloRouterContext;
    params: Record<string, string>;
  }) => {
    const { apollo, notFound, missing } = await loadBajourArticle({
      data: { [by]: params[by] },
    });

    mergeApolloCache(context.apolloClient, apollo);

    if (notFound) {
      await bailOutNotFound(context);
    }

    return { missing };
  };
