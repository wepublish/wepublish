import { createFileRoute } from '@tanstack/react-router';
import {
  articleJsonLd,
  FourOhFourPage,
} from '@wepublish/utils/website/tanstack';

import { StandaloneArticlePage } from '../../../components/article-page';
import { notFoundHead } from '../../../integration/default-head';
import { articleLoader } from '../../../integration/load-article';

export const Route = createFileRoute('/a/id/$id')({
  loader: ({ context, params: { id } }) =>
    articleLoader(context, { id, variant: 'default' }),
  head: ({ match, params: { id } }) => ({
    ...articleJsonLd(match.context, { id }),
    ...notFoundHead({ match }),
  }),
  component: ArticleById,
  notFoundComponent: FourOhFourPage,
});

function ArticleById() {
  const { id } = Route.useParams();

  return <StandaloneArticlePage id={id} />;
}
