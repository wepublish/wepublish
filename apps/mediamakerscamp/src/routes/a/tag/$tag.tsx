import { createFileRoute } from '@tanstack/react-router';
import { tagRoute } from '@wepublish/utils/website/tanstack';

import { withNotFoundHead } from '../../../integration/default-head';

const route = tagRoute();

export const Route = createFileRoute('/a/tag/$tag')({
  ...route,
  head: withNotFoundHead(route.head),
});
