import { referrerPolicyFor } from '@wepublish/utils/website/tanstack';

import { ISR_60, NO_STORE } from './cache-rules';
import { redirectHeaders, resolveRedirect, withoutLocale } from './redirects';

const browser = new Headers({ accept: 'text/html,application/xhtml+xml' });
const navigation = new Headers({ 'sec-fetch-dest': 'document' });
const client = new Headers({ accept: '*/*' });

describe('resolveRedirect', () => {
  // next.config.js, under every locale prefix; wepublish.ch answered these on 2026-12-12.
  it.each([
    ['/home', '', '/'],
    ['/home', '?x=1', '/?x=1'],
    ['/de/home', '', '/de'],
    ['/fr/home', '', '/fr'],
    ['/default/home', '', '/'],
    ['/Home', '', '/'],
    ['/de/Home', '', '/de'],
    ['/DE/HOME', '', '/DE'],
    ['/das-projekt', '', '/'],
    ['/de/das-projekt', '', '/de'],
    ['/fr/das-projekt', '?a=1&b=2', '/fr?a=1&b=2'],
    ['/profile/subscription', '', '/profile'],
    ['/de/profile/subscription', '', '/de/profile'],
    ['/fr/profile/subscription', '?foo=bar', '/fr/profile?foo=bar'],
  ])('sends %s%s to %s with 308', (pathname, search, location) => {
    expect(resolveRedirect(pathname, search, client)).toEqual({
      location,
      status: 308,
    });
    expect(resolveRedirect(pathname, search, browser)).toEqual({
      location,
      status: 308,
    });
  });

  // Next's own canonicalisation, before any rule.
  it.each([
    ['/de/', '', '/de'],
    ['/fr/a/', '', '/fr/a'],
    ['/de/home/', '', '/de/home'],
    ['/de/author/', '?page=2', '/de/author?page=2'],
    ['//de', '', '/de'],
    ['/de//start', '', '/de/start'],
  ])('drops the extra slashes of %s%s', (pathname, search, location) => {
    expect(resolveRedirect(pathname, search, browser)).toEqual({
      location,
      status: 308,
    });
  });

  // proxy.ts: a browser on an address without a language lands on the German one.
  it.each([
    ['/', '', '/de'],
    ['/start', '?x=1', '/de/start'],
    ['/a/vision', '', '/de/a/vision'],
    ['/default', '', '/de'],
    ['/default/start', '', '/de/start'],
    ['/xx/start', '', '/de/xx/start'],
    ['/default/de', '', '/de'],
    ['/default/de/start', '', '/de/start'],
    ['/default/DE', '', '/DE'],
    ['/default/fr', '', '/de/fr'],
    ['/default/default', '', '/de/default'],
    ['/editorial', '', '/de/editorial'],
    ['/apiary', '', null],
    ['/editor', '', null],
    ['/editor/articles', '?page=2', null],
    ['/api/health', '', null],
    ['/rss.xml', '', null],
    ['/llms.txt', '', null],
    ['/favicon.ico', '', null],
    ['/deployed_version', '', null],
    ['/_serverFn/abc', '', null],
    ['/de', '', null],
    ['/fr/start', '', null],
    ['/DE/start', '', null],
  ])('sends a browser from %s%s to %s', (pathname, search, location) => {
    expect(resolveRedirect(pathname, search, browser)).toEqual(
      location && { location, status: 307 }
    );
    expect(resolveRedirect(pathname, search, navigation)).toEqual(
      location && { location, status: 307 }
    );
  });

  it.each(['/', '/start', '/a/vision', '/default/start', '/de', '/fr/a'])(
    'serves %s as it is to a request that is no page view',
    pathname => {
      expect(resolveRedirect(pathname, '', client)).toBeNull();
    }
  );
});

describe('redirectHeaders', () => {
  // proxy.ts's 307 left with next.config.js#headers() of its source; wepublish.ch answered these on 2026-12-13.
  it.each([
    ['/login', NO_STORE],
    ['/LOGIN', NO_STORE],
    ['/default/login', NO_STORE],
    ['/profile', NO_STORE],
    ['/profile/x', NO_STORE],
    ['/mitmachen', NO_STORE],
    ['/login/x', ISR_60],
    ['/mitmachen/x', ISR_60],
    ['/start', ISR_60],
    ['/', ISR_60],
    ['/default/de/login', ISR_60],
  ])('sends the 307 from %s with %s', (pathname, cacheControl) => {
    const redirect = resolveRedirect(pathname, '', browser);

    expect(redirect?.status).toBe(307);
    expect(redirect && redirectHeaders(redirect, pathname)).toEqual({
      location: redirect?.location,
      'cache-control': cacheControl,
      'referrer-policy': referrerPolicyFor(withoutLocale(pathname)),
    });
  });

  it('sends a 308 with its location only', () => {
    expect(
      redirectHeaders({ location: '/de', status: 308 }, '/de/home')
    ).toEqual({ location: '/de' });
  });
});

describe('withoutLocale', () => {
  // Next matched next.config.js#headers() below every locale prefix, in any case.
  it.each([
    ['/de/login', '/login'],
    ['/DE/profile/x', '/profile/x'],
    ['/default/welcome', '/welcome'],
    ['/fr', '/'],
    ['/login', '/login'],
    ['/dex/login', '/dex/login'],
  ])('takes the locale off %s', (pathname, path) => {
    expect(withoutLocale(pathname)).toBe(path);
  });

  it.each(['/de/login', '/fr/profile', '/default/confirm-email', '/De/code/x'])(
    'gives %s the Referrer-Policy Next gave it',
    pathname => {
      expect(referrerPolicyFor(withoutLocale(pathname))).toBe('no-referrer');
    }
  );
});
