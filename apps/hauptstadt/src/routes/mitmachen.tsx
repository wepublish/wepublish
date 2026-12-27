import { createFileRoute } from '@tanstack/react-router';
import { PageContainer } from '@wepublish/page/website';
import {
  pageJsonLdHead,
  subscribeRouteLoader,
} from '@wepublish/utils/website/tanstack';
import { PageDocument } from '@wepublish/website/api';
import { z } from 'zod';

// Outside the content loader: its public cache header would win over the no-store /mitmachen needs.
export const Route = createFileRoute('/mitmachen')({
  validateSearch: z.object({
    jwt: z.string().optional(),
    tag: z.string().optional(),
    memberPlanBySlug: z.string().optional(),
    additionalMemberPlans: z.string().optional(),
    firstName: z.string().optional(),
    lastName: z.string().optional(),
    mail: z.string().optional(),
    userId: z.string().optional(),
    discountCode: z.string().optional(),
    deactivateSubscriptionId: z.string().optional(),
    upgradeSubscriptionId: z.string().optional(),
  }),
  loaderDeps: ({ search: { jwt } }) => ({ jwt }),
  loader: async ctx => {
    const [subscribe] = await Promise.all([
      subscribeRouteLoader(ctx),
      ctx.context.apolloClient.query({
        query: PageDocument,
        variables: { slug: 'mitmachen' },
      }),
    ]);

    return subscribe;
  },
  head: pageJsonLdHead({ slug: 'mitmachen' }),
  component: Mitmachen,
});

function Mitmachen() {
  return <PageContainer slug="mitmachen" />;
}
