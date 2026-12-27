import { createFileRoute } from '@tanstack/react-router';
import {
  ApolloRouterContext,
  EventListSearch,
  eventListSearchSchema,
  mergeApolloCache,
} from '@wepublish/utils/website/tanstack';

import { eventListVariables } from '../../components/event-list-filter';
import { TsriEventListPage } from '../../components/event-list-page';
import { defaultHead } from '../../integration/default-head';
import { loadEventList } from '../../integration/load-event-list';

export const Route = createFileRoute('/event/')({
  validateSearch: eventListSearchSchema,
  loaderDeps: ({ search }) => search,
  loader: async ({
    context: { apolloClient },
    deps,
  }: {
    context: ApolloRouterContext;
    deps: EventListSearch;
  }) => {
    const { apollo } = await loadEventList({ data: eventListVariables(deps) });

    mergeApolloCache(apolloClient, apollo);
  },
  component: TsriEventListPage,
  head: defaultHead,
});
