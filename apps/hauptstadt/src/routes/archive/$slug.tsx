import { createFileRoute } from '@tanstack/react-router';
import {
  articleJsonLd,
  FourOhFourPage,
} from '@wepublish/utils/website/tanstack';

import { StandaloneArticlePage } from '../../components/article-page';
import { notFoundHead } from '../../integration/default-head';
import { articleLoader } from '../../integration/load-article';

export const Route = createFileRoute('/archive/$slug')({
  loader: ({ context, params: { slug } }) =>
    articleLoader(context, { slug, variant: 'archive' }),
  head: ({ match, params: { slug } }) => ({
    ...articleJsonLd(match.context, { slug }),
    ...notFoundHead({ match }),
  }),
  component: ArchivedArticle,
  notFoundComponent: FourOhFourPage,
});

function ArchivedArticle() {
  const { slug } = Route.useParams();

  return <StandaloneArticlePage slug={slug} />;
}
