import { resolveRedirect } from './redirects';

describe('resolveRedirect', () => {
  it.each([
    ['/profile/subscription', '', '/profile'],
    ['/profile/subscription', '?foo=bar', '/profile?foo=bar'],
    ['/PROFILE/Subscription', '', '/profile'],
  ])('sends %s%s to %s with a 308', (pathname, search, location) => {
    expect(resolveRedirect(pathname, search)).toEqual({
      location,
      status: 308,
    });
  });

  // Next's own canonicalisation, before any next.config.js rule.
  it.each([
    ['/a/', '', '/a'],
    ['/mitmachen/', '', '/mitmachen'],
    ['/author/', '?page=2', '/author?page=2'],
    [
      '/profile/subscription/deactivated/',
      '',
      '/profile/subscription/deactivated',
    ],
    ['/profile/subscription/', '', '/profile/subscription'],
    ['//a', '', '/a'],
    ['/a//hallo-welt', '', '/a/hallo-welt'],
    ['/a//', '', '/a/'],
    ['/a///', '', '/a/'],
    ['/a//b//', '?x=1', '/a/b/?x=1'],
  ])('drops the extra slashes of %s%s', (pathname, search, location) => {
    expect(resolveRedirect(pathname, search)).toEqual({
      location,
      status: 308,
    });
  });

  it('never answers with a protocol-relative location', () => {
    expect(resolveRedirect('//evil.example/', '')?.location).toBe(
      '/evil.example/'
    );
  });

  it.each([
    '/',
    '/a',
    '/a/hallo-welt',
    '/a/tag/Politik',
    '/profile',
    '/profile/subscription/abc',
    '/profile/subscription/deactivated',
    '/profile/subscriptions',
    '/mitmachen',
  ])('leaves %s alone', pathname => {
    expect(resolveRedirect(pathname, '')).toBeNull();
  });
});
