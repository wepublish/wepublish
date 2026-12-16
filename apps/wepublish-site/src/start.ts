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
import { redirectHeaders, resolveRedirect, withoutLocale } from './redirects';

const SERVER_FUNCTION_BASE = '/_serverFn';

// next.config.js#redirects() and proxy.ts ran before any page; a request middleware is the only place that sees every path.
const nextConfigRedirects = createMiddleware({ type: 'request' }).server(
  async ({ next, request }) => {
    if (isEditorRequest(request)) {
      return next();
    }

    const { pathname, search } = new URL(request.url);
    const redirect = resolveRedirect(pathname, search, request.headers);

    if (redirect) {
      return new Response(null, {
        status: redirect.status,
        headers: redirectHeaders(redirect, pathname),
      });
    }

    return next();
  }
);

const cacheHeaders = createMiddleware({ type: 'request' }).server(
  async ({ next, request }) => {
    const result = await next();
    const { pathname } = new URL(request.url);

    result.response.headers.set(
      'cache-control',
      responseCacheControl(
        pathname,
        result.response.status,
        result.response.headers.get('cache-control')
      )
    );

    return result;
  }
);

// next.config.js#headers() sent a Referrer-Policy with every page, matched below the locale prefix.
const referrerPolicy = createMiddleware({ type: 'request' }).server(
  async ({ next, request }) => {
    const result = await next();

    if (!result.response.headers.has('referrer-policy')) {
      result.response.headers.set(
        'referrer-policy',
        referrerPolicyFor(withoutLocale(new URL(request.url).pathname))
      );
    }

    return result;
  }
);

// Only server functions: a reader following a link from elsewhere is a cross-site navigation.
const csrf = createCsrfMiddleware({
  filter: ({ request }) =>
    new URL(request.url).pathname.startsWith(SERVER_FUNCTION_BASE),
  allowRequestsWithoutOriginCheck: true,
});

// Isomorphic so the client bundle does not pull in all of @sentry/react.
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
    nextConfigRedirects,
    cacheHeaders,
    referrerPolicy,
    csrf,
  ],
  functionMiddleware: [...sentry.fn],
}));
