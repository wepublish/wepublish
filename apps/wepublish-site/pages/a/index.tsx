import {
  articlesPerPage,
  WepArticleOverview,
} from '@wepublish/tenant/wepublish-site';
import { getApiUrl } from '@wepublish/utils/website';
import {
  addClientCacheToProps,
  getApiClient,
  NavigationListDocument,
  PeerProfileDocument,
} from '@wepublish/website/api';
import { GetStaticProps } from 'next';

import {
  prefetchLanguageArticles,
  useLanguageArticles,
} from '../../src/language-articles';
import { usePageParam } from '../../src/use-page-param';

// The articles of the language of the page, as the API pages them
export default function ArticleOverview() {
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

export const getStaticProps = (async ({ locale }) => {
  if (!getApiUrl()) {
    return { props: {}, revalidate: 1 };
  }

  const client = getApiClient(getApiUrl(), []);

  await Promise.all([
    prefetchLanguageArticles(client, { locale, perPage: articlesPerPage }),
    client.query({
      query: NavigationListDocument,
    }),
    client.query({
      query: PeerProfileDocument,
    }),
  ]);

  return {
    props: addClientCacheToProps(client, {}),
    revalidate: 60,
  };
}) satisfies GetStaticProps;
