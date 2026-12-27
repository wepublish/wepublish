import { createRouter } from '@tanstack/react-router';
import {
  apolloRouterOptions,
  createRouterApolloClient,
  ErrorPage,
  FourOhFourPage,
} from '@wepublish/utils/website/tanstack';
import { registerSentryClient } from '@wepublish/utils/website/tanstack/sentry/client';

import { localeRewrite } from './locale-rewrite';
import { routeTree } from './routeTree.gen';

export function getRouter() {
  const apolloClient = createRouterApolloClient();

  const router = createRouter({
    routeTree,
    rewrite: localeRewrite,
    defaultPreload: 'render',
    // As long as Next kept getStaticProps JSON: a finite window re-runs loaders and blanks the article.
    defaultPreloadStaleTime: Infinity,
    defaultStaleTime: Infinity,
    scrollRestoration: true,
    defaultNotFoundComponent: FourOhFourPage,
    defaultErrorComponent: ErrorPage,
    ...apolloRouterOptions(apolloClient),
  });

  if (typeof window !== 'undefined') {
    void registerSentryClient(router);
  }

  return router;
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
