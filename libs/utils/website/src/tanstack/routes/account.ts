import { redirect } from '@tanstack/react-router';
import { z } from 'zod';

import { mergeApolloCache } from '../apollo';
import {
  DeactivatedSubscriptionsPage,
  loadDeactivatedSubscriptions,
} from '../pages/deactivated-subscriptions-page';
import {
  ConfirmEmailPageOptions,
  createConfirmEmailPage,
} from '../pages/confirm-email-page';
import { FourOhFourPage } from '../pages/404-page';
import { loadLogin } from '../pages/login-page';
import {
  loadPastGiftCodes,
  PastGiftCodesPage,
} from '../pages/past-gift-codes-page';
import { loadProfile, ProfilePage } from '../pages/profile-page';
import { loadSubscribe } from '../pages/subscribe-page';
import { loadSubscription, SubscriptionPage } from '../pages/subscription-page';
import {
  ApolloRouterContext,
  bailOutNotFound,
  jwtSearchSchema,
} from './shared';

/**
 * Everything behind the auth guard.
 *
 * These loaders go through `createServerFn` rather than querying the router's
 * Apollo client directly, because they need the auth cookie and may mint a
 * session from `?jwt=`. The router's client stays anonymous so the SSR HTML
 * for public pages remains CDN cacheable; the per-request authenticated cache
 * is merged in with `mergeApolloCache`.
 *
 * All of these must be `no-store` — see the `/profile` and `/login` rules in
 * the app's `src/start.ts`.
 */

/** `pages/profile/index.tsx` */
export const profileRoute = () => ({
  validateSearch: jwtSearchSchema.extend({
    // Set by the confirm-email page once the new address is in place.
    emailConfirmed: z.string().optional(),
    // Only in confirmation mails sent before /confirm-email existed.
    confirmEmailChange: z.string().optional(),
    // The double opt-in mail of a newsletter list (`RoutedProfileNewsletter`).
    confirmNewsletter: z.string().optional(),
  }),
  // Such a mail links here with the address to confirm. Its token confirms
  // that address and logs nobody in, so the page made for it takes over.
  beforeLoad: ({
    search: { jwt, confirmEmailChange },
  }: {
    search: { jwt?: string; confirmEmailChange?: string };
  }) => {
    if (jwt && confirmEmailChange) {
      throw redirect({
        href: `/confirm-email?token=${encodeURIComponent(jwt)}`,
      });
    }
  },
  loaderDeps: ({ search: { jwt } }: { search: { jwt?: string } }) => ({ jwt }),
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
  component: ProfilePage,
});

/**
 * `pages/confirm-email.tsx`: the link in the email-change confirmation mail.
 * Confirmed from the browser, so it renders nothing user-specific on the
 * server — but its address carries the token: keep it `no-store`.
 */
export const confirmEmailRoute = (options: ConfirmEmailPageOptions = {}) => {
  const loginPath = options.loginPath ?? '/login';

  return {
    validateSearch: z.object({ token: z.string().optional() }),
    beforeLoad: ({ search }: { search: { token?: string } }) => {
      if (!search.token) {
        throw redirect({ href: loginPath });
      }
    },
    component: createConfirmEmailPage({ ...options, loginPath }),
  };
};

/** `pages/profile/subscription/[id].tsx` */
export const subscriptionRoute = () => ({
  validateSearch: jwtSearchSchema,
  loaderDeps: ({ search: { jwt } }: { search: { jwt?: string } }) => ({ jwt }),
  loader: async ({
    context,
    deps: { jwt },
    params: { id },
  }: {
    context: ApolloRouterContext;
    deps: { jwt?: string };
    params: { id: string };
  }) => {
    const { sessionToken, subscriptionMissing, apollo } =
      await loadSubscription({ data: { id, jwt } });

    mergeApolloCache(context.apolloClient, apollo);

    if (subscriptionMissing) {
      await bailOutNotFound(context);
    }

    return { sessionToken };
  },
  component: SubscriptionPage,
  notFoundComponent: FourOhFourPage,
});

/** `pages/profile/subscription/deactivated.tsx` */
export const deactivatedSubscriptionsRoute = () => ({
  validateSearch: jwtSearchSchema,
  loaderDeps: ({ search: { jwt } }: { search: { jwt?: string } }) => ({ jwt }),
  loader: async ({
    context: { apolloClient },
    deps: { jwt },
  }: {
    context: ApolloRouterContext;
    deps: { jwt?: string };
  }) => {
    const { sessionToken, apollo } = await loadDeactivatedSubscriptions({
      data: { jwt },
    });

    mergeApolloCache(apolloClient, apollo);

    return { sessionToken };
  },
  component: DeactivatedSubscriptionsPage,
});

/** `pages/profile/gift-codes.tsx` */
export const pastGiftCodesRoute = () => ({
  validateSearch: jwtSearchSchema,
  loaderDeps: ({ search: { jwt } }: { search: { jwt?: string } }) => ({ jwt }),
  loader: async ({
    context: { apolloClient },
    deps: { jwt },
  }: {
    context: ApolloRouterContext;
    deps: { jwt?: string };
  }) => {
    const { sessionToken, apollo } = await loadPastGiftCodes({
      data: { jwt },
    });

    mergeApolloCache(apolloClient, apollo);

    return { sessionToken };
  },
  component: PastGiftCodesPage,
});

/**
 * `pages/mitmachen.tsx` — the subscribe flow. Tenants differ in which member
 * plans they offer, so only the loader is shared; the component stays in the
 * app.
 */
export const subscribeRouteLoader = async ({
  context: { apolloClient },
  deps: { jwt },
}: {
  context: ApolloRouterContext;
  deps: { jwt?: string };
}) => {
  const { sessionToken, apollo } = await loadSubscribe({ data: { jwt } });

  mergeApolloCache(apolloClient, apollo);

  return { sessionToken };
};

/**
 * `pages/login.tsx`. The Next page's `getInitialProps` did exactly one thing:
 * exchange a `?jwt=` for a session cookie. The component stays in the app
 * because the copy around the form is tenant specific.
 */
export const loginRouteLoader = async ({
  context: { apolloClient },
  deps: { jwt },
}: {
  context: ApolloRouterContext;
  deps: { jwt?: string };
}) => {
  const { sessionToken, apollo } = await loadLogin({ data: { jwt } });

  mergeApolloCache(apolloClient, apollo);

  return { sessionToken };
};

/** Search params a login page must accept. */
export const loginSearchSchema = jwtSearchSchema.extend({
  intended: z.string().optional(),
  mail: z.string().optional(),
  requirePassword: z.coerce.boolean().optional(),
  error: z.string().optional(),
});
