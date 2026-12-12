import {
  cacheControlFor,
  ERROR_NO_STORE,
  ISR_60,
  NO_STORE,
  responseCacheControl,
} from './cache-rules';

describe('cacheControlFor', () => {
  // What next.config.js sent as no-store, with and without a locale: no wepublish-site route reads the session.
  it.each([
    '/profile',
    '/de/profile',
    '/fr/profile/subscription/sub-1',
    '/mitmachen',
    '/de/mitmachen',
    '/login',
    '/fr/login',
    '/api/health',
    '/api/rss-feed',
    '/de/api/health',
    '/_serverFn/abc',
  ])('never stores %s', pathname => {
    expect(cacheControlFor(pathname)).toBe(NO_STORE);
  });

  it.each([
    '/',
    '/de',
    '/fr',
    '/start',
    '/de/start',
    '/fr/a/vision',
    '/de/a',
    '/de/a/tag/news',
    '/de/author',
    '/de/author/karl-merkli',
    '/de/event',
    '/de/event/abc',
    '/de/id/abc',
    '/fr/a/id/abc',
    '/de/logins',
    '/apis',
    '/llms.txt',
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
    expect(responseCacheControl('/de/a/nope', 404, ISR_60)).toBe(
      ERROR_NO_STORE
    );
    expect(responseCacheControl('/', 500, null)).toBe(ERROR_NO_STORE);
    expect(ERROR_NO_STORE).toBe('private, no-store, max-age=0');
  });

  it('keeps the header a successful response set for itself', () => {
    expect(responseCacheControl('/rss.xml', 200, 'public, max-age=599')).toBe(
      'public, max-age=599'
    );
  });

  it('falls back to the table for a response without one', () => {
    expect(responseCacheControl('/de/profile', 200, null)).toBe(NO_STORE);
    expect(responseCacheControl('/de/a', 200, null)).toBe(ISR_60);
  });
});
