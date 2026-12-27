import { createFileRoute } from '@tanstack/react-router';
import { articleByIdRoute } from '@wepublish/utils/website/tanstack';

import {
  RELATED_TAKE,
  TsriArticlePage,
} from '../../../components/article-page';
import { withNotFoundHead } from '../../../integration/default-head';

const route = articleByIdRoute({ relatedTake: RELATED_TAKE });

export const Route = createFileRoute('/a/id/$id')({
  ...route,
  head: withNotFoundHead(route.head),
  component: TsriArticlePage,
});
