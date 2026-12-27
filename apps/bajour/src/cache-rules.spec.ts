import {
  cacheControlFor,
  ERROR_NO_STORE,
  ISR_60,
  NO_STORE,
  responseCacheControl,
} from './cache-rules';

describe('cacheControlFor', () => {
  // What bajour.ch sent as no-store on 2026-12-12: the reader's own data, a token in the address, or an api route.
  it.each([
    '/profile',
    '/profile/subscription/sub-1',
    '/profile/subscription/deactivated',
    '/mitmachen',
    '/login',
    '/confirm-email',
    '/api/health',
    '/api/llms',
    '/_serverFn/abc',
  ])('never stores %s', pathname => {
    expect(cacheControlFor(pathname)).toBe(NO_STORE);
  });

  // bajour's search was getServerSideProps, and bajour.ch still sent the 59 s window for it.
  it.each([
    '/',
    '/a/some-article',
    '/a',
    '/a/tag/Kurz-News',
    '/author',
    '/event',
    '/search',
    '/signup',
    '/impressum',
    '/logins',
    '/apis',
    '/mitmachenx',
  ])('gives %s the 59 s window', pathname => {
    expect(cacheControlFor(pathname)).toBe(ISR_60);
  });

  it('sends the same window as the Next tenants', () => {
    expect(ISR_60).toBe(
      'public, max-age=59, s-maxage=59, stale-if-error=86400'
    );
  });

  it('keeps hashed build assets for good', () => {
    expect(cacheControlFor('/_build/assets/app-abc123.js')).toBe(
      'public, max-age=31536000, immutable'
    );
  });
});

describe('responseCacheControl', () => {
  it('never stores an error response, whatever the loader decided', () => {
    expect(responseCacheControl('/a/nope', 404, ISR_60)).toBe(ERROR_NO_STORE);
    expect(responseCacheControl('/', 500, null)).toBe(ERROR_NO_STORE);
    expect(ERROR_NO_STORE).toBe('private, no-store, max-age=0');
  });

  it('keeps the header a successful response set for itself', () => {
    expect(responseCacheControl('/rss.xml', 200, 'public, max-age=599')).toBe(
      'public, max-age=599'
    );
  });

  it('falls back to the table for a response without one', () => {
    expect(responseCacheControl('/profile', 200, null)).toBe(NO_STORE);
    expect(responseCacheControl('/mitmachen', 200, null)).toBe(NO_STORE);
    expect(responseCacheControl('/login', 302, null)).toBe(NO_STORE);
    expect(responseCacheControl('/a', 200, null)).toBe(ISR_60);
  });
});
