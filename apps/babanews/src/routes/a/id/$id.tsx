import { createFileRoute } from '@tanstack/react-router';
import { articleByIdRoute } from '@wepublish/utils/website/tanstack';

import { BabanewsArticlePage } from '../../../components/article-page';
import { withFallbackHead } from '../../../integration/default-head';

const route = articleByIdRoute();

export const Route = createFileRoute('/a/id/$id')({
  ...route,
  head: withFallbackHead(route.head),
  component: BabanewsArticlePage,
});
