import { useRouterState } from '@tanstack/react-router';
import { toInternalHref } from '@wepublish/utils/website/tanstack';

export const LANGUAGES = ['de', 'fr'];

// Next's i18n defaultLocale: the locale of an address without a language.
export const DEFAULT_LOCALE = 'default';

const LOCALES = [DEFAULT_LOCALE, ...LANGUAGES];

// Next matched the locale of an address case-insensitively.
export const toLocale = (segment: string | undefined) => {
  const locale = segment?.toLowerCase();

  return locale && LOCALES.includes(locale) ? locale : undefined;
};

export const localeOfPath = (pathname: string) =>
  toLocale(pathname.split('/')[1]) ?? DEFAULT_LOCALE;

// The router's paths always carry the locale, the address leaves out the default one.
export const toPublicPath = (pathname: string) =>
  pathname.replace(/^\/default(?=\/|$)/, '') || '/';

// What next/link made of an href on a page in `locale`.
export const localizeHref = (href: string | undefined, locale: string) => {
  const internal = toInternalHref(href, process.env.WEBSITE_URL);

  if (!internal?.startsWith('/')) {
    return href;
  }

  const [, pathname = '', rest = ''] = /^([^?#]*)(.*)$/.exec(internal) ?? [];
  const first = pathname.split('/')[1];

  if (toLocale(first) || first.toLowerCase() === 'api') {
    return internal;
  }

  return `/${locale}${pathname === '/' ? '' : pathname}${rest}`;
};

// The resolved location: while a navigation loads, the shown page keeps its locale.
export const usePageLocale = () =>
  useRouterState({
    select: ({ location, resolvedLocation }) =>
      localeOfPath((resolvedLocation ?? location).pathname),
  });
