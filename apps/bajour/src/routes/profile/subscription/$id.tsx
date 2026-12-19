import { createFileRoute } from '@tanstack/react-router';
import {
  SubscriptionPage,
  subscriptionRoute,
} from '@wepublish/utils/website/tanstack';

import { defaultHead, notFoundHead } from '../../../integration/default-head';
import { withBajourContainer } from '../../../integration/with-container';

export const Route = createFileRoute('/profile/subscription/$id')({
  ...subscriptionRoute(),
  component: withBajourContainer(SubscriptionPage),
  // A 404 is the /404 page Next's fetch404 sent, with its PageSEO title and JSON-LD.
  head: ctx =>
    ctx.match.status === 'notFound' ? notFoundHead(ctx) : defaultHead(),
});
