import { createFileRoute } from '@tanstack/react-router';
import { legacyRedirectHandler } from '@wepublish/utils/website/tanstack/server';

export const Route = createFileRoute('/api/llms')({
  server: {
    handlers: { GET: () => legacyRedirectHandler('/llms.txt') },
  },
});
