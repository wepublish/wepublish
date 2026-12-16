import { toLocale, toPublicPath } from '@wepublish/tenant/wepublish-site';
import { isEditorPath } from '@wepublish/utils/website/tanstack/editor-host';

// The server routes; Next served llms.txt below every locale too.
const SERVER_ROUTE =
  /^\/(api|_serverFn|sitemap)(\/|$)|^\/(rss\.xml|atom\.xml|feed\.json|sitemap\.xml|llms\.txt)$/;
const LOCALIZED_LLMS = /^\/(default|de|fr)(\/llms\.txt)$/i;

// Next's i18n routing: every page path starts with its locale, one without a language is `default`.
export const toInternalPath = (pathname: string) => {
  if (LOCALIZED_LLMS.test(pathname)) {
    return pathname.replace(LOCALIZED_LLMS, '$2');
  }

  if (
    SERVER_ROUTE.test(pathname) ||
    isEditorPath(pathname) ||
    toLocale(pathname.split('/')[1])
  ) {
    return pathname;
  }

  return `/default${pathname === '/' ? '' : pathname}`;
};

export const localeRewrite = {
  input: ({ url }: { url: URL }) => {
    url.pathname = toInternalPath(url.pathname);

    return url;
  },
  output: ({ url }: { url: URL }) => {
    url.pathname = toPublicPath(url.pathname);

    return url;
  },
};
