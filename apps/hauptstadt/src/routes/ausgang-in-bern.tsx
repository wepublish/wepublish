import { createFileRoute } from '@tanstack/react-router';
import { ArticleWrapper } from '@wepublish/article/website';
import {
  articleJsonLd,
  mergeApolloCache,
} from '@wepublish/utils/website/tanstack';
import { useWebsiteBuilder } from '@wepublish/website/builder';

import { StandaloneArticlePage } from '../components/article-page';
import { defaultHead } from '../integration/default-head';
import { loadAusgangInBern } from '../integration/load-article';

export const Route = createFileRoute('/ausgang-in-bern')({
  loader: async ({ context: { apolloClient } }) => {
    const { apollo, articleId } = await loadAusgangInBern();

    mergeApolloCache(apolloClient, apollo);

    return { articleId };
  },
  // The article brings its own title; without one the page needs the site's.
  head: ({ match, loaderData }) =>
    loaderData?.articleId ?
      articleJsonLd(match.context, { id: loaderData.articleId })
    : defaultHead(),
  component: AusgangInBern,
});

function AusgangInBern() {
  const { articleId } = Route.useLoaderData();
  const {
    elements: { Paragraph },
  } = useWebsiteBuilder();

  if (!articleId) {
    return (
      <ArticleWrapper>
        <Paragraph>
          Zurzeit ist kein Nachtleben-Artikel verfügbar. Schau später wieder
          vorbei.
        </Paragraph>
      </ArticleWrapper>
    );
  }

  return <StandaloneArticlePage id={articleId} />;
}
