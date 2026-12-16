import { createFileRoute } from '@tanstack/react-router';
import { pageByIdRoute } from '@wepublish/utils/website/tanstack';

import { withFallbackHead } from '../../integration/default-head';

const route = pageByIdRoute();

export const Route = createFileRoute('/id/$id')({
  ...route,
  head: withFallbackHead(route.head),
});
