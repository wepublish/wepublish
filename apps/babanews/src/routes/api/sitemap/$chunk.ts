import { createFileRoute } from '@tanstack/react-router';
import { legacyRedirectHandler } from '@wepublish/utils/website/tanstack/server';

// pages/api/sitemap/[chunk].ts; in single mode every chunk 404s, there as at /sitemap/<chunk>.
export const Route = createFileRoute('/api/sitemap/$chunk')({
  server: {
    handlers: {
      GET: ({ params }) =>
        legacyRedirectHandler(`/sitemap/${encodeURIComponent(params.chunk)}`),
    },
  },
});
