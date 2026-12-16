import { createFileRoute } from '@tanstack/react-router';
import { ArticleContainer } from '@wepublish/article/website';
import {
  articleJsonLd,
  bailOutNotFound,
  FourOhFourPage,
  mergeApolloCache,
} from '@wepublish/utils/website/tanstack';

import {
  LocaleHeadContext,
  withFallbackHead,
} from '../../../../integration/default-head';
import { loadArticle } from '../../../../integration/loaders';

export const Route = createFileRoute('/$locale/a/id/$id')({
  loader: async ({ context, params: { id } }) => {
    const { apollo, notFound, missing } = await loadArticle({ data: { id } });

    mergeApolloCache(context.apolloClient, apollo);

    if (notFound) {
      await bailOutNotFound(context);
    }

    return { missing };
  },
  head: withFallbackHead(
    ({ match, params: { id } }: LocaleHeadContext<{ id: string }>) =>
      articleJsonLd(match.context, { id })
  ),
  component: ArticleById,
  notFoundComponent: FourOhFourPage,
});

function ArticleById() {
  const { id } = Route.useParams();

  return <ArticleContainer id={id} />;
}
