import { createFileRoute } from '@tanstack/react-router';
import { ContentWidthProvider } from '@wepublish/content/website';
import { PageContainer } from '@wepublish/page/website';
import { homePageRoute } from '@wepublish/utils/website/tanstack';
import { LinkContext } from '@wepublish/website/builder';

import { defaultHead } from '../integration/default-head';

/** `pages/index.tsx` — eager link prefetching, and the page spans the full
 * content width, as `pages/index.tsx` had it. */
export const Route = createFileRoute('/')({
  ...homePageRoute(),
  // Only when no page renders PageSEO: a second <title> would win over it.
  head: ({ loaderData }) => (loaderData?.notFound ? defaultHead() : {}),
  component: () => (
    <LinkContext.Provider value={{ prefetch: true }}>
      <ContentWidthProvider fullWidth>
        <PageContainer slug={''} />
      </ContentWidthProvider>
    </LinkContext.Provider>
  ),
});
