import { createFileRoute } from '@tanstack/react-router';
import { eventListRoute } from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../../integration/default-head';

export const Route = createFileRoute('/event/')({
  ...eventListRoute(),
  // pages/event/index.tsx prefetched other variables: the list loaded in the browser, in the reader's time zone.
  loader: undefined,
  head: defaultHead,
});
