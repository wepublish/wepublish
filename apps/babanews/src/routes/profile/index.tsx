import styled from '@emotion/styled';
import { createFileRoute } from '@tanstack/react-router';
import { ContentWrapper } from '@wepublish/content/website';
import { PersonalDataFormContainer } from '@wepublish/user/website';
import {
  ApolloRouterContext,
  jwtSearchSchema,
  mergeApolloCache,
  withAuthGuard,
} from '@wepublish/utils/website/tanstack';
import { useWebsiteBuilder } from '@wepublish/website/builder';

import { defaultHead } from '../../integration/default-head';
import { loadProfile } from '../../integration/load-profile';

const ProfileWrapper = styled(ContentWrapper)`
  gap: ${({ theme }) => theme.spacing(2)};
`;

export const Route = createFileRoute('/profile/')({
  validateSearch: jwtSearchSchema,
  loaderDeps: ({ search: { jwt } }) => ({ jwt }),
  loader: async ({
    context: { apolloClient },
    deps: { jwt },
  }: {
    context: ApolloRouterContext;
    deps: { jwt?: string };
  }) => {
    const { sessionToken, apollo } = await loadProfile({ data: { jwt } });

    mergeApolloCache(apolloClient, apollo);

    return { sessionToken };
  },
  component: withAuthGuard(Profile),
  head: defaultHead,
});

function Profile() {
  const {
    elements: { H4 },
  } = useWebsiteBuilder();

  return (
    <ProfileWrapper>
      <H4 component={'h1'}>Profil</H4>

      <PersonalDataFormContainer />
    </ProfileWrapper>
  );
}
