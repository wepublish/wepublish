import {
  sentryGlobalFunctionMiddleware,
  sentryGlobalRequestMiddleware,
} from '@sentry/tanstackstart-react';
import {
  createCsrfMiddleware,
  createIsomorphicFn,
  createMiddleware,
  createStart,
} from '@tanstack/react-start';
import { referrerPolicyFor } from '@wepublish/utils/website/tanstack';
import { isEditorRequest } from '@wepublish/utils/website/tanstack/editor-host';

import { responseCacheControl } from './cache-rules';
import { trailingSlashRedirect } from './integration/trailing-slash';

const SERVER_FUNCTION_BASE = '/_serverFn';

// Next's own trailing-slash redirect: a 308 without cache-control, before any route runs.
const trailingSlash = createMiddleware({ type: 'request' }).server(
  async ({ next, request }) => {
    if (isEditorRequest(request)) {
      return next();
    }

    const location = trailingSlashRedirect(new URL(request.url));

    if (location) {
      return new Response(null, { status: 308, headers: { location } });
    }

    return next();
  }
);

const cacheHeaders = createMiddleware({ type: 'request' }).server(
  async ({ next, request }) => {
    const result = await next();
    const { pathname } = new URL(request.url);
    const cacheControl = responseCacheControl(
      pathname,
      result.response.status,
      result.response.headers.get('cache-control')
    );

    if (cacheControl) {
      result.response.headers.set('cache-control', cacheControl);
    }

    return result;
  }
);

// next.config.js#headers() sent a Referrer-Policy with every page.
const referrerPolicy = createMiddleware({ type: 'request' }).server(
  async ({ next, request }) => {
    const result = await next();

    if (!result.response.headers.has('referrer-policy')) {
      result.response.headers.set(
        'referrer-policy',
        referrerPolicyFor(new URL(request.url).pathname)
      );
    }

    return result;
  }
);

// Filtered to server functions: a top-level navigation from another site is cross-site too.
const csrf = createCsrfMiddleware({
  filter: ({ request }) =>
    new URL(request.url).pathname.startsWith(SERVER_FUNCTION_BASE),
  allowRequestsWithoutOriginCheck: true,
});

// createIsomorphicFn keeps @sentry/react (+457 KB) out of the client entry chunk.
const sentryMiddleware = createIsomorphicFn()
  .server(() => ({
    request: [sentryGlobalRequestMiddleware],
    fn: [sentryGlobalFunctionMiddleware],
  }))
  .client(() => ({ request: [], fn: [] }));

const sentry = sentryMiddleware();

export const startInstance = createStart(() => ({
  requestMiddleware: [
    ...sentry.request,
    trailingSlash,
    cacheHeaders,
    referrerPolicy,
    csrf,
  ],
  functionMiddleware: [...sentry.fn],
}));
