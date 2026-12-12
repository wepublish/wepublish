import { createFileRoute } from '@tanstack/react-router';
import { legacyRedirectHandler } from '@wepublish/utils/website/tanstack/server';

export const Route = createFileRoute('/api/atom-feed')({
  server: {
    handlers: { GET: () => legacyRedirectHandler('/atom.xml') },
  },
});
