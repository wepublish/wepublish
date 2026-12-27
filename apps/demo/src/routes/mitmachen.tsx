import { createFileRoute } from '@tanstack/react-router';
import { PageContainer } from '@wepublish/page/website';
import { getPageShell } from '@wepublish/utils/website';
import {
  jwtSearchSchema,
  pageJsonLdHead,
  subscribeRouteLoader,
} from '@wepublish/utils/website/tanstack';
import { PageDocument, PageQuery } from '@wepublish/website/api';

import { withFallbackHead } from '../integration/default-head';

// Only jwt is validated: the subscribe block reads the rest raw, and `?userId=123` would fail a z.string().
export const Route = createFileRoute('/mitmachen')({
  validateSearch: jwtSearchSchema,
  loaderDeps: ({ search: { jwt } }) => ({ jwt }),
  loader: async ctx => {
    const [page, subscribe] = await Promise.all([
      ctx.context.apolloClient.query<PageQuery>({
        query: PageDocument,
        variables: { slug: 'mitmachen' },
      }),
      subscribeRouteLoader(ctx),
    ]);

    return {
      ...subscribe,
      shell: getPageShell(page.data?.page),
      missing: !page.data?.page,
    };
  },
  head: withFallbackHead(pageJsonLdHead({ slug: 'mitmachen' })),
  component: Mitmachen,
});

function Mitmachen() {
  return <PageContainer slug="mitmachen" />;
}
