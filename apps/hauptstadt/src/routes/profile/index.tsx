import { createFileRoute } from '@tanstack/react-router';
import { ContentWidthProvider } from '@wepublish/content/website';
import { PageContainer } from '@wepublish/page/website';
import { HauptstadtContentFullWidth } from '@wepublish/tenant/hauptstadt';
import {
  ApolloRouterContext,
  ProfilePage,
  profileRoute,
} from '@wepublish/utils/website/tanstack';
import { PageDocument } from '@wepublish/website/api';

// Outside the content loader: its public cache header would win over the no-store /profile needs.
export const Route = createFileRoute('/profile/')({
  ...profileRoute(),
  loader: async (ctx: {
    context: ApolloRouterContext;
    deps: { jwt?: string };
  }) => {
    const [profile] = await Promise.all([
      profileRoute().loader(ctx),
      ctx.context.apolloClient.query({
        query: PageDocument,
        variables: { slug: 'profile' },
      }),
    ]);

    return profile;
  },
  component: Profile,
});

function Profile() {
  return (
    <PageContainer slug="profile">
      <HauptstadtContentFullWidth>
        <ContentWidthProvider fullWidth>
          <ProfilePage />
        </ContentWidthProvider>
      </HauptstadtContentFullWidth>
    </PageContainer>
  );
}
