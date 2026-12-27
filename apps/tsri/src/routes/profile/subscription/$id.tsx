import { createFileRoute } from '@tanstack/react-router';
import { subscriptionRoute } from '@wepublish/utils/website/tanstack';

import { defaultHead, notFoundHead } from '../../../integration/default-head';

export const Route = createFileRoute('/profile/subscription/$id')({
  ...subscriptionRoute(),
  // A foreign id is the /404 page Next's fetch404 sent, with its PageSEO title and JSON-LD.
  head: ctx =>
    ctx.match.status === 'notFound' ? notFoundHead(ctx) : defaultHead(),
});
