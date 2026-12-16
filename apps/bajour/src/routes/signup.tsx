import styled from '@emotion/styled';
import { Typography } from '@mui/material';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import {
  IntendedRouteStorageKey,
  RegistrationFormContainer,
  useUser,
} from '@wepublish/authentication/website';
import { ContentWrapper } from '@wepublish/content/website';
import { BajourContainer as Container } from '@wepublish/tenant/bajour';
import { useWebsiteBuilder } from '@wepublish/website/builder';
import { deleteCookie, getCookie } from 'cookies-next';
import { useEffect } from 'react';

import { defaultHead } from '../integration/default-head';

const SignupWrapper = styled(ContentWrapper)`
  justify-content: center;
`;

// Its getStaticProps only prefetched navigation and peer profile, which the root loader does for every page.
export const Route = createFileRoute('/signup')({
  component: SignUp,
  head: defaultHead,
});

function SignUp() {
  const { hasUser } = useUser();
  const navigate = useNavigate();
  const {
    elements: { H3, Link },
  } = useWebsiteBuilder();

  useEffect(() => {
    if (!hasUser) {
      return;
    }

    const intendedRoute = getCookie(IntendedRouteStorageKey)?.toString();
    deleteCookie(IntendedRouteStorageKey);

    navigate({ href: intendedRoute ?? '/profile', replace: true });
  }, [hasUser, navigate]);

  return (
    <Container>
      <SignupWrapper>
        <div>
          <H3 component="h1">Registriere dich noch heute</H3>

          <Typography
            variant="body1"
            sx={{
              marginBottom: '16px',
            }}
          >
            (Falls du schon einen Account hast,{' '}
            <Link href={'/login'}>klicke hier.</Link>)
          </Typography>
        </div>

        <RegistrationFormContainer fields={['firstName']} />
      </SignupWrapper>
    </Container>
  );
}
