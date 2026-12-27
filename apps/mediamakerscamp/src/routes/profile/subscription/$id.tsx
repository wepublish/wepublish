import { createFileRoute } from '@tanstack/react-router';
import { subscriptionRoute } from '@wepublish/utils/website/tanstack';

import { pageHead } from '../../../integration/default-head';

// A foreign id is the /404 page Next's fetch404 sent, with its PageSEO title and JSON-LD.
export const Route = createFileRoute('/profile/subscription/$id')({
  ...subscriptionRoute(),
  head: pageHead,
});
