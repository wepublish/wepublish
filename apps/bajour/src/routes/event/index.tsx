import { createFileRoute } from '@tanstack/react-router';
import {
  EventListPage,
  eventListRoute,
} from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../../integration/default-head';
import { withBajourContainer } from '../../integration/with-container';

export const Route = createFileRoute('/event/')({
  ...eventListRoute(),
  component: withBajourContainer(EventListPage),
  head: defaultHead,
});
