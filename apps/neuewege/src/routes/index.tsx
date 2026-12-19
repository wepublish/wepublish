import { createFileRoute } from '@tanstack/react-router';
import { ContentWidthProvider } from '@wepublish/content/website';
import { PageContainer } from '@wepublish/page/website';
import { homePageRoute } from '@wepublish/utils/website/tanstack';
import { LinkContext } from '@wepublish/website/builder';

import { withFallbackHead } from '../integration/default-head';

const route = homePageRoute();

// The CMS has no home page: the fallback title is the only <title> it gets.
export const Route = createFileRoute('/')({
  ...route,
  head: withFallbackHead(route.head),
  component: () => (
    <LinkContext.Provider value={{ prefetch: true }}>
      <ContentWidthProvider fullWidth>
        <PageContainer slug={''} />
      </ContentWidthProvider>
    </LinkContext.Provider>
  ),
});
