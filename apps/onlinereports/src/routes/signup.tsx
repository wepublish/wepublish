import styled from '@emotion/styled';
import { Typography } from '@mui/material';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import {
  IntendedRouteStorageKey,
  RegistrationFormContainer,
  useUser,
} from '@wepublish/authentication/website';
import { useWebsiteBuilder } from '@wepublish/website/builder';
import { deleteCookie, getCookie } from 'cookies-next';
import { useEffect } from 'react';

import { defaultHead } from '../integration/default-head';

const SignupWrapper = styled('div')`
  display: grid;
  justify-content: center;
`;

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

  // In an effect, not during render as the Next page did: a render React repeats would navigate twice.
  useEffect(() => {
    if (!hasUser) {
      return;
    }

    const intendedRoute = getCookie(IntendedRouteStorageKey)?.toString();
    deleteCookie(IntendedRouteStorageKey);

    navigate({ href: intendedRoute ?? '/profile', replace: true });
  }, [hasUser, navigate]);

  return (
    <SignupWrapper>
      <H3 component="h1">Registrieren Sie sich noch heute</H3>
      <Typography
        variant="body1"
        sx={{
          marginBottom: '16px',
        }}
      >
        (Falls Sie schon einen Account haben,{' '}
        <Link href={'/login'}>klicken Sie hier.</Link>)
      </Typography>
      <RegistrationFormContainer fields={['firstName']} />
    </SignupWrapper>
  );
}
