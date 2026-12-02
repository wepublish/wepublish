import { EventContainer } from '@wepublish/event/website';
import { z } from 'zod';

import { mergeApolloCache } from '../apollo';
import { FourOhFourPage } from '../pages/404-page';
import {
  DEFAULT_EVENT_LIST_TAKE,
  EventListPage,
  eventListSearchSchema,
  loadEvent,
  loadEventList,
} from '../pages/event-list-page';
import { ApolloRouterContext, bailOutNotFound, useRouteParams } from './shared';

/** `pages/event/index.tsx` */
export const eventListRoute = ({
  take = DEFAULT_EVENT_LIST_TAKE,
  canonicalUrl = '/event',
}: { take?: number; canonicalUrl?: string } = {}) => ({
  validateSearch: eventListSearchSchema,
  loaderDeps: ({ search }: { search: z.infer<typeof eventListSearchSchema> }) =>
    search,
  loader: async ({
    context: { apolloClient },
    deps,
  }: {
    context: ApolloRouterContext;
    deps: z.infer<typeof eventListSearchSchema>;
  }) => {
    const { apollo } = await loadEventList({ data: { search: deps, take } });

    mergeApolloCache(apolloClient, apollo);
  },
  component: () => (
    <EventListPage
      take={take}
      canonicalUrl={canonicalUrl}
    />
  ),
});

const eventRoute = <Params extends { id: string } | { slug: string }>() => ({
  loader: async ({
    context,
    params,
  }: {
    context: ApolloRouterContext;
    params: Params;
  }) => {
    const { apollo, notFound } = await loadEvent({ data: params });

    mergeApolloCache(context.apolloClient, apollo);

    if (notFound) {
      await bailOutNotFound(context);
    }
  },
  notFoundComponent: FourOhFourPage,
});

/** `pages/event/[slug].tsx` */
export const eventBySlugRoute = () => ({
  ...eventRoute<{ slug: string }>(),
  component: EventBySlug,
});

/** `pages/event/id/[id].tsx` */
export const eventByIdRoute = () => ({
  ...eventRoute<{ id: string }>(),
  component: EventById,
});

function EventBySlug() {
  const { slug } = useRouteParams<{ slug: string }>();

  return <EventContainer slug={slug} />;
}

function EventById() {
  const { id } = useRouteParams<{ id: string }>();

  return <EventContainer id={id} />;
}
