import { createFileRoute } from '@tanstack/react-router';
import {
  ArticleListPage,
  articleListRoute,
} from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../../integration/default-head';
import { withBajourContainer } from '../../integration/with-container';

export const Route = createFileRoute('/a/')({
  ...articleListRoute(),
  component: withBajourContainer(ArticleListPage),
  head: defaultHead,
});
