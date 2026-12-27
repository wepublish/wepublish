import styled from '@emotion/styled';
import { createFileRoute } from '@tanstack/react-router';
import { SliderWrapper } from '@wepublish/block-content/website';
import { ContentWidthProvider } from '@wepublish/content/website';
import { PageContainer } from '@wepublish/page/website';
import { BestOfWePublishWrapper } from '@wepublish/tenant/bajour';
import {
  ApolloRouterContext,
  mergeApolloCache,
  pageJsonLdHead,
} from '@wepublish/utils/website/tanstack';
import { LinkContext } from '@wepublish/website/builder';

import { withFallbackHead } from '../integration/default-head';
import { HOME_SLUG, loadHome } from '../integration/load-home';

const Homepage = styled(PageContainer)`
  grid-column: -1/1;
  gap: ${({ theme }) => theme.spacing(3)};

  ${BestOfWePublishWrapper} {
    padding-left: calc(100% / 24);
    padding-right: calc(100% / 24);
  }

  ${({ theme }) => theme.breakpoints.up('sm')} {
    gap: ${({ theme }) => theme.spacing(6)};
  }

  ${({ theme }) => theme.breakpoints.up('md')} {
    gap: ${({ theme }) => theme.spacing(5)};

    ${SliderWrapper} {
      padding-left: calc(100% / 12);
      padding-right: calc(100% / 12);
    }
  }

  ${({ theme }) => theme.breakpoints.up('lg')} {
    grid-column: 2/3;

    ${BestOfWePublishWrapper} {
      padding: 0;
    }
  }

  ${({ theme }) => theme.breakpoints.up('xl')} {
    gap: ${({ theme }) => theme.spacing(10)};
  }
`;

export const Route = createFileRoute('/')({
  loader: async ({
    context: { apolloClient },
  }: {
    context: ApolloRouterContext;
  }) => {
    const { apollo, shell, missing } = await loadHome();

    mergeApolloCache(apolloClient, apollo);

    return { shell, missing };
  },
  head: withFallbackHead(pageJsonLdHead({ slug: HOME_SLUG })),
  component: Index,
});

function Index() {
  return (
    <LinkContext.Provider value={{ prefetch: true }}>
      <ContentWidthProvider fullWidth>
        <Homepage slug={HOME_SLUG} />
      </ContentWidthProvider>
    </LinkContext.Provider>
  );
}
