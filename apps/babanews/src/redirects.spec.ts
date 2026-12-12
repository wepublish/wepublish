import { resolveRedirect } from './redirects';

describe('resolveRedirect', () => {
  it.each([
    ['/profile/subscription', '', '/profile', 308],
    ['/profile/subscription', '?foo=bar', '/profile?foo=bar', 308],
    ['/Profile/Subscription', '', '/profile', 308],
  ])('sends %s%s to %s with %s', (pathname, search, location, status) => {
    expect(resolveRedirect(pathname, search)).toEqual({ location, status });
  });

  // Next's own canonicalisation, before any next.config.js rule.
  it.each([
    ['/a/', '', '/a'],
    ['/a/tag/kultur/', '', '/a/tag/kultur'],
    ['/author/', '?page=2', '/author?page=2'],
    ['/event/', '', '/event'],
    ['/profile/subscription/', '', '/profile/subscription'],
    ['//signup', '', '/signup'],
    ['/a//slug', '', '/a/slug'],
  ])('drops the extra slashes of %s%s', (pathname, search, location) => {
    expect(resolveRedirect(pathname, search)).toEqual({
      location,
      status: 308,
    });
  });

  it.each([
    '/',
    '/a',
    '/a/some-article',
    '/a/tag/kultur',
    '/a/id/01a25fdb-0aa5-7b54-8656-48f7c054fe2f',
    '/author',
    '/event',
    '/profile',
    '/profile/subscription/abc',
    '/profile/subscriptions',
    '/signup',
    '/mitmachen',
  ])('leaves %s alone', pathname => {
    expect(resolveRedirect(pathname, '')).toBeNull();
  });
});
