import { createFileRoute, useNavigate } from '@tanstack/react-router';
import {
  IntendedRouteStorageKey,
  RegistrationFormContainer,
  useUser,
} from '@wepublish/authentication/website';
import { PageContainer } from '@wepublish/page/website';
import { HauptstadtContentFullWidth } from '@wepublish/tenant/hauptstadt';
import { mergeApolloCache } from '@wepublish/utils/website/tanstack';
import { deleteCookie, getCookie } from 'cookies-next';
import { useEffect } from 'react';

import { defaultHead } from '../integration/default-head';
import { loadSignup } from '../integration/load-signup';

export const Route = createFileRoute('/signup')({
  loader: async ({ context: { apolloClient } }) => {
    const { apollo } = await loadSignup();

    mergeApolloCache(apolloClient, apollo);
  },
  component: SignUp,
  head: defaultHead,
});

function SignUp() {
  const { hasUser } = useUser();
  const navigate = useNavigate();

  useEffect(() => {
    if (!hasUser) {
      return;
    }

    const intendedRoute = getCookie(IntendedRouteStorageKey)?.toString();
    deleteCookie(IntendedRouteStorageKey);

    navigate({ href: intendedRoute ?? '/profile', replace: true });
  }, [hasUser, navigate]);

  return (
    <PageContainer slug="signup">
      <HauptstadtContentFullWidth>
        <RegistrationFormContainer
          fields={['firstName', 'address', 'emailRepeated']}
        />
      </HauptstadtContentFullWidth>
    </PageContainer>
  );
}
