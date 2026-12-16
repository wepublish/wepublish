import { createFileRoute } from '@tanstack/react-router';
import { AuthorPage, authorRoute } from '@wepublish/utils/website/tanstack';

import { defaultHead, notFoundHead } from '../../integration/default-head';
import { withBajourContainer } from '../../integration/with-container';

export const Route = createFileRoute('/author/$slug')({
  ...authorRoute(),
  component: withBajourContainer(AuthorPage),
  // A 404 keeps the CMS 404 page's PageSEO title, the one next/head kept over _app.tsx's.
  head: ctx =>
    ctx.match.status === 'notFound' ? notFoundHead(ctx) : defaultHead(),
});
