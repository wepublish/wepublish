import { createFileRoute } from '@tanstack/react-router';
import { createSitemapFetchHandlers } from '@wepublish/feed/website';
import { createSsrClient } from '@wepublish/utils/website/tanstack/server';

import { sitemapConfig } from '../sitemap';

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: ({ request }) =>
        createSitemapFetchHandlers(sitemapConfig, {
          getClient: createSsrClient,
        }).sitemap(request),
    },
  },
});
