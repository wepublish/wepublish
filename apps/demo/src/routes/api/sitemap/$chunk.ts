import { createFileRoute } from '@tanstack/react-router';
import { legacyRedirectHandler } from '@wepublish/utils/website/tanstack/server';

// Next's sitemap index listed its chunks here; search engines still hold those URLs.
export const Route = createFileRoute('/api/sitemap/$chunk')({
  server: {
    handlers: {
      GET: ({ params }) =>
        legacyRedirectHandler(`/sitemap/${encodeURIComponent(params.chunk)}`),
    },
  },
});
