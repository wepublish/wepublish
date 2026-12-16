import { createRouter } from '@tanstack/react-router';
import {
  apolloRouterOptions,
  createRouterApolloClient,
  ErrorPage,
  FourOhFourPage,
} from '@wepublish/utils/website/tanstack';
import { editorRewrite } from '@wepublish/utils/website/tanstack/editor-host';
import { registerSentryClient } from '@wepublish/utils/website/tanstack/sentry/client';

import { routeTree } from './routeTree.gen';
import { parseSearch, stringifySearch } from './search-params';

export function getRouter() {
  const apolloClient = createRouterApolloClient();

  const router = createRouter({
    routeTree,
    rewrite: editorRewrite,
    // Next matched case-sensitively; /PROFILE must not reach a no-store route outside the lowercase cache rules.
    caseSensitive: true,
    defaultPreload: 'render',
    // As long as Next kept getStaticProps JSON: a finite window re-runs loaders and blanks the article.
    defaultPreloadStaleTime: Infinity,
    defaultStaleTime: Infinity,
    scrollRestoration: true,
    defaultNotFoundComponent: FourOhFourPage,
    defaultErrorComponent: ErrorPage,
    parseSearch,
    stringifySearch,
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
