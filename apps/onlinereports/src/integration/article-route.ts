import {
  ApolloRouterContext,
  articleJsonLd,
  bailOutNotFound,
  FourOhFourPage,
  JsonLdHeadContext,
  mergeApolloCache,
} from '@wepublish/utils/website/tanstack';

import { OnlineReportsArticlePage } from '../components/article-page';
import { withNotFoundHead } from './default-head';
import { loadArticle } from './load-article';

/** pages/a/[slug].tsx, which pages/a/id/[id].tsx re-exported. */
export const articleRoute = (by: 'slug' | 'id') => ({
  loader: async ({
    context,
    params,
  }: {
    context: ApolloRouterContext;
    params: Record<string, string>;
  }) => {
    const { apollo, notFound } = await loadArticle({
      data: { [by]: params[by] },
    });

    mergeApolloCache(context.apolloClient, apollo);

    if (notFound) {
      await bailOutNotFound(context);
    }
  },
  head: withNotFoundHead(
    ({
      match,
      params,
    }: JsonLdHeadContext & { params: Record<string, string> }) =>
      articleJsonLd(match.context, { [by]: params[by] })
  ),
  component: OnlineReportsArticlePage,
  notFoundComponent: FourOhFourPage,
});
