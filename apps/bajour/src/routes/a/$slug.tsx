import { createFileRoute } from '@tanstack/react-router';
import {
  articleJsonLd,
  FourOhFourPage,
  JsonLdHeadContext,
} from '@wepublish/utils/website/tanstack';

import { BajourArticlePage } from '../../components/article-page';
import { withFallbackHead } from '../../integration/default-head';
import { bajourArticleLoader } from '../../integration/load-article';

export const Route = createFileRoute('/a/$slug')({
  loader: bajourArticleLoader('slug'),
  head: withFallbackHead(
    ({
      match,
      params: { slug },
    }: JsonLdHeadContext & { params: { slug: string } }) =>
      articleJsonLd(match.context, { slug })
  ),
  component: BajourArticlePage,
  notFoundComponent: FourOhFourPage,
});
