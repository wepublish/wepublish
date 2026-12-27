import { useQuery } from '@apollo/client/react';
import { createFileRoute } from '@tanstack/react-router';
import {
  eventOverviewVariables,
  WepEventOverview,
} from '@wepublish/tenant/wepublish-site';
import { mergeApolloCache } from '@wepublish/utils/website/tanstack';
import { EventListDocument } from '@wepublish/website/api';

import { defaultHead } from '../../../integration/default-head';
import { loadEventOverview } from '../../../integration/loaders';
import { pageFromSearch, usePageParam } from '../../../use-page-param';

export const Route = createFileRoute('/$locale/event/')({
  loaderDeps: ({ search }) => ({ page: pageFromSearch(search) }),
  loader: async ({ context: { apolloClient }, deps: { page } }) => {
    const { apollo } = await loadEventOverview({ data: { page } });

    mergeApolloCache(apolloClient, apollo);
  },
  component: EventList,
  head: defaultHead,
});

// new Date() outside the component for the compiler's purity rule; only its day matters.
const variablesFor = (page: number) => eventOverviewVariables(new Date(), page);

// The coming events and one page of the past ones, as the API pages them
function EventList() {
  const { page, setPage } = usePageParam();
  const variables = variablesFor(page);

  const upcoming = useQuery(EventListDocument, {
    fetchPolicy: 'cache-first',
    variables: variables.upcoming,
  });
  const past = useQuery(EventListDocument, {
    fetchPolicy: 'cache-first',
    variables: variables.past,
  });
  // Keeps the shown page while the next one loads
  const pastEvents = past.data ?? past.previousData;

  return (
    <WepEventOverview
      upcoming={upcoming.data?.events.nodes ?? []}
      past={pastEvents?.events.nodes ?? []}
      pastCount={pastEvents?.events.totalCount ?? 0}
      page={page}
      onPageChange={setPage}
    />
  );
}
