import { createFileRoute } from '@tanstack/react-router';
import { eventRoute } from '@wepublish/utils/website/tanstack';

import { withNotFoundHead } from '../../../integration/default-head';

const route = eventRoute();

export const Route = createFileRoute('/$locale/event/$id')({
  ...route,
  head: withNotFoundHead(route.head),
});
