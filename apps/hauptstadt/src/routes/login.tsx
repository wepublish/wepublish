import { createFileRoute, useNavigate } from '@tanstack/react-router';
import {
  IntendedRouteExpiryInSeconds,
  IntendedRouteStorageKey,
  LoginFormContainer,
  useUser,
} from '@wepublish/authentication/website';
import { PageContainer } from '@wepublish/page/website';
import { HauptstadtContentFullWidth } from '@wepublish/tenant/hauptstadt';
import {
  ApolloRouterContext,
  loginRouteLoader,
  loginSearchSchema,
} from '@wepublish/utils/website/tanstack';
import { PageDocument } from '@wepublish/website/api';
import { deleteCookie, getCookie, setCookie } from 'cookies-next';
import { add } from 'date-fns';
import { useEffect, useRef } from 'react';

// Outside the content loader: its public cache header would win over the no-store /login needs.
export const Route = createFileRoute('/login')({
  validateSearch: loginSearchSchema,
  loaderDeps: ({ search: { jwt } }) => ({ jwt }),
  loader: async (ctx: {
    context: ApolloRouterContext;
    deps: { jwt?: string };
  }) => {
    const [login] = await Promise.all([
      loginRouteLoader(ctx),
      ctx.context.apolloClient.query({
        query: PageDocument,
        variables: { slug: 'login' },
      }),
    ]);

    return login;
  },
  component: Login,
});

function Login() {
  const { sessionToken } = Route.useLoaderData();
  const { intended, mail, requirePassword } = Route.useSearch();
  const { hasUser, setToken } = useUser();
  const navigate = useNavigate();
  const isRedirecting = useRef(false);

  useEffect(() => {
    if (sessionToken) {
      setToken(sessionToken);
    }
  }, [sessionToken, setToken]);

  // In effects, not during render: a render React repeats would consume the intended route twice.
  useEffect(() => {
    if (intended?.startsWith('/')) {
      setCookie(IntendedRouteStorageKey, intended, {
        expires: add(new Date(), { seconds: IntendedRouteExpiryInSeconds }),
      });
    }
  }, [intended]);

  useEffect(() => {
    if (!hasUser || isRedirecting.current) {
      return;
    }

    isRedirecting.current = true;

    const intendedRoute = getCookie(IntendedRouteStorageKey)?.toString();
    deleteCookie(IntendedRouteStorageKey);

    navigate({ href: intendedRoute ?? '/profile', replace: true });
  }, [hasUser, navigate]);

  return (
    <PageContainer slug="login">
      <HauptstadtContentFullWidth>
        <LoginFormContainer
          defaults={{
            email: mail,
            requirePassword: !!requirePassword,
          }}
        />
      </HauptstadtContentFullWidth>
    </PageContainer>
  );
}
