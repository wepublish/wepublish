import { createFileRoute } from '@tanstack/react-router';
import {
  articleJsonLd,
  FourOhFourPage,
  JsonLdHeadContext,
} from '@wepublish/utils/website/tanstack';

import { BajourArticlePage } from '../../../components/article-page';
import { withFallbackHead } from '../../../integration/default-head';
import { bajourArticleLoader } from '../../../integration/load-article';

export const Route = createFileRoute('/a/id/$id')({
  loader: bajourArticleLoader('id'),
  head: withFallbackHead(
    ({
      match,
      params: { id },
    }: JsonLdHeadContext & { params: { id: string } }) =>
      articleJsonLd(match.context, { id })
  ),
  component: BajourArticlePage,
  notFoundComponent: FourOhFourPage,
});
