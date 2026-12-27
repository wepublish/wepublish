import { redirect } from '@tanstack/react-router';

type RenewalMailRedirectContext = {
  params: { _splat?: string };
  location: { searchStr: string };
};

// next.config.js's `/p/:path*` 307 for the October 2026 renewal mail; keeps the ?jwt= login token.
export const renewalMailRedirect = ({
  params,
  location,
}: RenewalMailRedirectContext) => {
  throw redirect({
    href: `/${params._splat ?? ''}${location.searchStr}`,
    statusCode: 307,
  });
};
