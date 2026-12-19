import { createFileRoute } from '@tanstack/react-router';
import { ContentWidthProvider } from '@wepublish/content/website';
import { PageContainer } from '@wepublish/page/website';
import { DailyBriefingContext } from '@wepublish/tenant/tsri';
import {
  ApolloRouterContext,
  homePageRoute,
  loadDailyBriefing,
} from '@wepublish/utils/website/tanstack';
import { LinkContext } from '@wepublish/website/builder';

const BRIEFING = { count: 4, folderId: '90c02813e1' };

export const Route = createFileRoute('/')({
  ...homePageRoute(),
  loader: async (ctx: { context: ApolloRouterContext }) => {
    const [page, campaigns] = await Promise.all([
      homePageRoute().loader(ctx),
      loadDailyBriefing({ data: BRIEFING }),
    ]);

    return { ...page, campaigns };
  },
  component: Index,
});

function Index() {
  const { campaigns } = Route.useLoaderData();

  return (
    <LinkContext.Provider value={{ prefetch: true }}>
      <DailyBriefingContext.Provider value={campaigns}>
        <ContentWidthProvider fullWidth={true}>
          <PageContainer slug={''} />
        </ContentWidthProvider>
      </DailyBriefingContext.Provider>
    </LinkContext.Provider>
  );
}
