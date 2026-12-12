import { createFileRoute } from '@tanstack/react-router';
import { feedHandler } from '@wepublish/utils/website/tanstack/server';
import { getSiteUrl } from '@wepublish/utils/website/tanstack/server';

import { getFeed } from '../feed';

export const Route = createFileRoute('/atom.xml')({
  server: {
    handlers: {
      GET: ({ request }) => feedHandler(request, getFeed, getSiteUrl, 'atom1'),
    },
  },
});
