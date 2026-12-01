import { useQuery } from '@apollo/client/react';
import {
  eventOverviewVariables,
  WepEventOverview,
} from '@wepublish/tenant/wepublish-site';
import { getApiUrl } from '@wepublish/utils/website';
import {
  addClientCacheToProps,
  EventListDocument,
  getApiClient,
  NavigationListDocument,
  PeerProfileDocument,
} from '@wepublish/website/api';
import { GetStaticProps } from 'next';

import { usePageParam } from '../../src/use-page-param';

// The coming events and one page of the past ones, as the API pages them
export default function EventList() {
  const { page, setPage } = usePageParam();
  const variables = eventOverviewVariables(new Date(), page);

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

export const getStaticProps = (async () => {
  if (!getApiUrl()) {
    return { props: {}, revalidate: 1 };
  }

  const client = getApiClient(getApiUrl(), []);
  const variables = eventOverviewVariables(new Date(), 1);

  await Promise.all([
    client.query({
      query: EventListDocument,
      variables: variables.upcoming,
    }),
    client.query({
      query: EventListDocument,
      variables: variables.past,
    }),
    client.query({
      query: NavigationListDocument,
    }),
    client.query({
      query: PeerProfileDocument,
    }),
  ]);

  return {
    props: addClientCacheToProps(client, {}),
    revalidate: 60,
  };
}) satisfies GetStaticProps;
