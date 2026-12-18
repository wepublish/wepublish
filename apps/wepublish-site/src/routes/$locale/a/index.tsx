import { createFileRoute } from '@tanstack/react-router';
import {
  articlesPerPage,
  WepArticleOverview,
} from '@wepublish/tenant/wepublish-site';
import { mergeApolloCache } from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../../../integration/default-head';
import { loadArticleOverview } from '../../../integration/loaders';
import { useLanguageArticles } from '../../../language-articles';
import { pageFromSearch, usePageParam } from '../../../use-page-param';

export const Route = createFileRoute('/$locale/a/')({
  loaderDeps: ({ search }) => ({ page: pageFromSearch(search) }),
  loader: async ({ context: { apolloClient, locale }, deps: { page } }) => {
    const { apollo } = await loadArticleOverview({ data: { locale, page } });

    mergeApolloCache(apolloClient, apollo);
  },
  component: ArticleOverview,
  head: defaultHead,
});

// The articles of the language of the page, as the API pages them
function ArticleOverview() {
  const { page, setPage } = usePageParam();
  const { articles, articleCount } = useLanguageArticles({
    page,
    perPage: articlesPerPage,
  });

  return (
    <WepArticleOverview
      articles={articles}
      articleCount={articleCount}
      page={page}
      onPageChange={setPage}
    />
  );
}
