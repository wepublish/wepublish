import styled from '@emotion/styled';
import { Typography } from '@mui/material';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import {
  IntendedRouteExpiryInSeconds,
  IntendedRouteStorageKey,
  LoginFormContainer,
  useUser,
} from '@wepublish/authentication/website';
import { ContentWrapper } from '@wepublish/content/website';
import { BajourContainer as Container } from '@wepublish/tenant/bajour';
import {
  loginRouteLoader,
  loginSearchSchema,
} from '@wepublish/utils/website/tanstack';
import { useWebsiteBuilder } from '@wepublish/website/builder';
import { deleteCookie, getCookie, setCookie } from 'cookies-next';
import { add } from 'date-fns';
import { useEffect, useRef } from 'react';

import { defaultHead } from '../integration/default-head';

const LoginWrapper = styled(ContentWrapper)`
  justify-content: center;
`;

export const Route = createFileRoute('/login')({
  validateSearch: loginSearchSchema,
  loaderDeps: ({ search: { jwt } }) => ({ jwt }),
  loader: loginRouteLoader,
  component: Login,
  head: defaultHead,
});

function Login() {
  const { sessionToken } = Route.useLoaderData();
  const { intended, mail, requirePassword } = Route.useSearch();
  const { hasUser, setToken } = useUser();
  const navigate = useNavigate();
  const isRedirecting = useRef(false);
  const {
    elements: { H3, Link },
  } = useWebsiteBuilder();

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
    <Container>
      <LoginWrapper>
        <div>
          <H3 component="h1">Login für Abonnent*innen</H3>

          {!mail ?
            <Typography sx={{ marginTop: 2 }}>
              Falls du noch keinen Account hast,{' '}
              <Link
                href={
                  '/mitmachen?memberPlanBySlug=bajour-member&additionalMemberPlans=upsell'
                }
              >
                klicke hier.
              </Link>
            </Typography>
          : <Typography sx={{ marginTop: 2 }}>
              So schön, bist du da. Aus Sicherheitsgründen müssen wir den Umweg
              über ein E-Mail gehen, das wir dir sofort zuschicken. Darin
              enthalten ist ein Link, mit dem du dein Abo einfach und schnell
              abschliessen kannst.
            </Typography>
          }
        </div>

        <LoginFormContainer
          defaults={{
            email: mail,
            requirePassword: !!requirePassword,
          }}
          disablePasswordLogin={!!mail}
        />
      </LoginWrapper>
    </Container>
  );
}
