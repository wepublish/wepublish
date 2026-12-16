import { useNavigate } from '@tanstack/react-router';
import {
  IntendedRouteExpiryInSeconds,
  IntendedRouteStorageKey,
  sanitizeIntendedRoute,
  useUser,
} from '@wepublish/authentication/website';
import { setCookie } from 'cookies-next';
import { add } from 'date-fns';
import {
  ComponentType,
  createElement,
  Fragment,
  PropsWithChildren,
  useEffect,
} from 'react';

import { useAsPath } from './router-hooks';

/**
 * Replacement for `withAuthGuard` from `@wepublish/utils/website`.
 * Same semantics: client-side only, stores the intended route in a cookie and
 * bounces to `/login`.
 */
const AuthGuard = ({ children }: PropsWithChildren) => {
  const { hasUser } = useUser();
  const navigate = useNavigate();
  const asPath = useAsPath();

  // In an effect: navigating during render restarts the /login load on every re-render and froze the tab.
  useEffect(() => {
    if (hasUser) {
      return;
    }

    setCookie(IntendedRouteStorageKey, sanitizeIntendedRoute(asPath), {
      expires: add(new Date(), {
        seconds: IntendedRouteExpiryInSeconds,
      }),
    });

    // Shared by every tenant's route tree, and wepublish-site's has no /login.
    navigate({ to: '/login' } as never);
  }, [hasUser, asPath, navigate]);

  if (hasUser) {
    // eslint-disable-next-line react/jsx-no-useless-fragment
    return <>{children}</>;
  }

  return <Fragment />;
};

export const withAuthGuard = <P extends object>(Cmp: ComponentType<P>) =>
  function AuthGuardWrapper(props: P) {
    return <AuthGuard>{createElement(Cmp, props)}</AuthGuard>;
  };
