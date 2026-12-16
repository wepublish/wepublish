import { composeRewrites, createRouter } from '@tanstack/react-router';
import {
  apolloRouterOptions,
  createRouterApolloClient,
  ErrorPage,
  FourOhFourPage,
} from '@wepublish/utils/website/tanstack';
import { editorRewrite } from '@wepublish/utils/website/tanstack/editor-host';
import { registerSentryClient } from '@wepublish/utils/website/tanstack/sentry/client';

import { localeRewrite } from './locale-rewrite';
import { routeTree } from './routeTree.gen';

export function getRouter() {
  const apolloClient = createRouterApolloClient();

  const router = createRouter({
    routeTree,
    // Editor first: its input adds /editor on the editor host, which the locale rewrite then leaves alone.
    rewrite: composeRewrites([editorRewrite, localeRewrite]),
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
