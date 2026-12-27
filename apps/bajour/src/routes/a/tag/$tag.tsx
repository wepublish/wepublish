import { createFileRoute } from '@tanstack/react-router';
import { TagPage, tagRoute } from '@wepublish/utils/website/tanstack';

import { withNotFoundHead } from '../../../integration/default-head';
import { withBajourContainer } from '../../../integration/with-container';

const route = tagRoute();

export const Route = createFileRoute('/a/tag/$tag')({
  ...route,
  head: withNotFoundHead(route.head),
  component: withBajourContainer(TagPage),
});
