import styled from '@emotion/styled';
import { createFileRoute } from '@tanstack/react-router';
import { ContentWidthProvider } from '@wepublish/content/website';
import { PageContainer } from '@wepublish/page/website';
import { homePageRoute } from '@wepublish/utils/website/tanstack';
import { LinkContext } from '@wepublish/website/builder';

import { withFallbackHead } from '../integration/default-head';

const Frontpage = styled(PageContainer)`
  padding-bottom: ${({ theme }) => theme.spacing(6)};
`;

const route = homePageRoute();

export const Route = createFileRoute('/')({
  ...route,
  head: withFallbackHead(route.head),
  component: Index,
});

function Index() {
  return (
    <LinkContext.Provider value={{ prefetch: true }}>
      <ContentWidthProvider fullWidth>
        <Frontpage slug={''} />
      </ContentWidthProvider>
    </LinkContext.Provider>
  );
}
