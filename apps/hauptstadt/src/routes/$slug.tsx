import { createFileRoute } from '@tanstack/react-router';
import { pageBySlugRoute } from '@wepublish/utils/website/tanstack';

import { withNotFoundHead } from '../integration/default-head';

const route = pageBySlugRoute();

export const Route = createFileRoute('/$slug')({
  ...route,
  head: withNotFoundHead(route.head),
});
