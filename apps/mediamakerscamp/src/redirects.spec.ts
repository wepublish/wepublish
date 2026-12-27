import { resolveRedirect } from './redirects';

describe('resolveRedirect', () => {
  it.each([
    ['/profile/subscription', '', '/profile'],
    ['/profile/subscription', '?foo=bar', '/profile?foo=bar'],
    ['/PROFILE/Subscription', '', '/profile'],
  ])('sends %s%s to %s with 308', (pathname, search, location) => {
    expect(resolveRedirect(pathname, search)).toEqual({
      location,
      status: 308,
    });
  });

  // Next's own canonicalisation, before any next.config.js rule.
  it.each([
    ['/a/', '', '/a'],
    ['/teilnahme/', '?x=1', '/teilnahme?x=1'],
    ['/Teilnahme/', '', '/Teilnahme'],
    ['/mitmachen/', '', '/mitmachen'],
    ['/author/olga-baranova/', '', '/author/olga-baranova'],
    [
      '/profile/subscription/deactivated/',
      '',
      '/profile/subscription/deactivated',
    ],
    ['//a', '', '/a'],
    ['/a//', '', '/a'],
    ['//evil.example/', '', '/evil.example'],
  ])('drops the extra slashes of %s%s', (pathname, search, location) => {
    expect(resolveRedirect(pathname, search)).toEqual({
      location,
      status: 308,
    });
  });

  it.each([
    '/',
    '/teilnahme',
    '/a',
    '/profile',
    '/profile/subscription/abc',
    '/profile/subscription/deactivated',
    '/profile/subscriptions',
    '/mitmachen',
  ])('leaves %s alone', pathname => {
    expect(resolveRedirect(pathname, '')).toBeNull();
  });
});
