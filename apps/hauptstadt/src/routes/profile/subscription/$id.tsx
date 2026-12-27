import { createFileRoute } from '@tanstack/react-router';
import { subscriptionRoute } from '@wepublish/utils/website/tanstack';

import { defaultHead, notFoundHead } from '../../../integration/default-head';

export const Route = createFileRoute('/profile/subscription/$id')({
  ...subscriptionRoute(),
  // A 404 keeps the CMS 404 page's PageSEO title, the one next/head kept over _app.tsx's.
  head: ctx =>
    ctx.match.status === 'notFound' ? notFoundHead(ctx) : defaultHead(),
});
