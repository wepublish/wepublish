import { useQuery } from '@apollo/client/react';
import { createFileRoute } from '@tanstack/react-router';
import { WepTeamPage } from '@wepublish/tenant/wepublish-site';
import { mergeApolloCache } from '@wepublish/utils/website/tanstack';
import { AuthorListDocument } from '@wepublish/website/api';

import { defaultHead } from '../../../integration/default-head';
import { loadTeam, teamVariables } from '../../../integration/loaders';

export const Route = createFileRoute('/$locale/author/')({
  loader: async ({ context: { apolloClient } }) => {
    const { apollo } = await loadTeam();

    mergeApolloCache(apolloClient, apollo);
  },
  component: AuthorList,
  head: defaultHead,
});

function AuthorList() {
  const { data } = useQuery(AuthorListDocument, {
    fetchPolicy: 'cache-first',
    variables: teamVariables,
  });

  return <WepTeamPage authors={data?.authors.nodes ?? []} />;
}
