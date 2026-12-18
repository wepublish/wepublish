import { createFileRoute } from '@tanstack/react-router';
import { articleBySlugRoute } from '@wepublish/utils/website/tanstack';

import { withFallbackHead } from '../../integration/default-head';

const route = articleBySlugRoute();

export const Route = createFileRoute('/a/$slug')({
  ...route,
  head: withFallbackHead(route.head),
});
