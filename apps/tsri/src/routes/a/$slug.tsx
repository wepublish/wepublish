import { createFileRoute } from '@tanstack/react-router';
import { articleBySlugRoute } from '@wepublish/utils/website/tanstack';

import { RELATED_TAKE, TsriArticlePage } from '../../components/article-page';
import { withNotFoundHead } from '../../integration/default-head';

const route = articleBySlugRoute({ relatedTake: RELATED_TAKE });

export const Route = createFileRoute('/a/$slug')({
  ...route,
  head: withNotFoundHead(route.head),
  component: TsriArticlePage,
});
