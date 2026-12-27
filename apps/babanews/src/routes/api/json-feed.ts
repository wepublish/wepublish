import { createFileRoute } from '@tanstack/react-router';
import { legacyRedirectHandler } from '@wepublish/utils/website/tanstack/server';

export const Route = createFileRoute('/api/json-feed')({
  server: {
    handlers: { GET: () => legacyRedirectHandler('/feed.json') },
  },
});
