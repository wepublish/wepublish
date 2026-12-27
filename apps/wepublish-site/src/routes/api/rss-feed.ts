import { createFileRoute } from '@tanstack/react-router';
import { legacyRedirectHandler } from '@wepublish/utils/website/tanstack/server';

export const Route = createFileRoute('/api/rss-feed')({
  server: {
    handlers: { GET: () => legacyRedirectHandler('/rss.xml') },
  },
});
