import { createFileRoute } from '@tanstack/react-router';
import { PageContainer } from '@wepublish/page/website';
import { getPageShell } from '@wepublish/utils/website';
import {
  ApolloRouterContext,
  bailOutNotFound,
  isNotFoundError,
  pageJsonLdHead,
} from '@wepublish/utils/website/tanstack';
import { PageDocument } from '@wepublish/website/api';

import { withFallbackHead } from '../integration/default-head';

// The CMS page, as `$slug` serves it, but outside the content loader: next.config.js sent it `no-store`.
export const Route = createFileRoute('/mitmachen')({
  loader: async ({ context }: { context: ApolloRouterContext }) => {
    const page = await context.apolloClient.query({
      query: PageDocument,
      variables: { slug: 'mitmachen' },
    });

    if (isNotFoundError(page.error)) {
      await bailOutNotFound(context);
    }

    return {
      shell: getPageShell(page.data?.page),
      missing: !page.data?.page,
    };
  },
  head: withFallbackHead(pageJsonLdHead({ slug: 'mitmachen' })),
  component: () => <PageContainer slug="mitmachen" />,
});
