import { createFileRoute } from '@tanstack/react-router';
import { pageByIdRoute } from '@wepublish/utils/website/tanstack';

import { withNotFoundHead } from '../../integration/default-head';

const route = pageByIdRoute();

export const Route = createFileRoute('/id/$id')({
  ...route,
  head: withNotFoundHead(route.head),
});
