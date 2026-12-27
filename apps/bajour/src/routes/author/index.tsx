import { createFileRoute } from '@tanstack/react-router';
import {
  AuthorListPage,
  authorListRoute,
} from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../../integration/default-head';
import { withBajourContainer } from '../../integration/with-container';

export const Route = createFileRoute('/author/')({
  ...authorListRoute(),
  component: withBajourContainer(AuthorListPage),
  head: defaultHead,
});
