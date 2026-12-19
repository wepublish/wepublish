import { redirect } from '@tanstack/react-router';

import { resolveRedirect } from '../redirects';

// start.ts only sees document requests: a client-side navigation to /tag/… (the menu's topics) rendered the 404 route.
export const redirectOnNavigation = ({
  location,
}: {
  location: { href: string };
}) => {
  const { pathname, search } = new URL(location.href, 'http://localhost');
  const target = resolveRedirect(pathname, search);

  if (target) {
    throw redirect({ href: target.location, statusCode: target.status });
  }
};
