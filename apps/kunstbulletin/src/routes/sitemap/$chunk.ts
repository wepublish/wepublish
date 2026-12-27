import { createFileRoute } from '@tanstack/react-router';
import { createSitemapFetchHandlers } from '@wepublish/feed/website';
import { createSsrClient } from '@wepublish/utils/website/tanstack/server';

import { sitemapConfig } from '../../sitemap';

export const Route = createFileRoute('/sitemap/$chunk')({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        createSitemapFetchHandlers(sitemapConfig, {
          getClient: createSsrClient,
        }).sitemapChunk(request, params.chunk),
    },
  },
});
