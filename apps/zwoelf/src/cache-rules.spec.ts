import {
  cacheControlFor,
  ERROR_NO_STORE,
  ISR_60,
  NO_STORE,
  responseCacheControl,
} from './cache-rules';

describe('cacheControlFor', () => {
  // Each of these loads the reader's own data on the server or carries a
  // token or code in its address. Cached, one reader's page is served to the
  // next visitor.
  it.each([
    '/profile',
    '/profile/subscription/sub-1',
    '/profile/subscription/deactivated',
    '/mitmachen',
    '/login',
    '/confirm-email',
    '/welcome',
    '/code/ABCDE-12345',
    '/_serverFn/abc',
    '/PROFILE',
    '/Login',
    '/%70rofile',
    '/profil%65/gift-codes',
    '/%70rofile/subscription/%E0',
    '/%6c%6fgin',
  ])('never stores %s', pathname => {
    expect(cacheControlFor(pathname)).toBe(NO_STORE);
  });

  it.each([
    '/',
    '/a/some-article',
    '/author',
    '/event',
    '/logins',
    '/search',
    '/searching',
    '/lager',
  ])('gives %s the window of a page without content to judge', pathname => {
    expect(cacheControlFor(pathname)).toBe(ISR_60);
  });

  // Byte for byte what the Next tenants send; Cloudflare must not get the
  // revalidate window as `s-maxage`.
  it('sends the same header as the Next tenants', () => {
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
  // Next sent this for every 404 and 5xx (`error-no-store.ts`), also when the
  // page would otherwise have had a window: a content loader sets its own
  // header before it bails out with `notFound()`.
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

  it('leaves a redirect with the header it set itself, like Next', () => {
    expect(responseCacheControl('/profile/subscription', 308, null)).toBe(null);
    expect(responseCacheControl('/a/', 307, null)).toBe(null);
    expect(responseCacheControl('/login', 302, NO_STORE)).toBe(NO_STORE);
  });

  it('falls back to the table for a successful response without one', () => {
    expect(responseCacheControl('/profile', 200, null)).toBe(NO_STORE);
    expect(responseCacheControl('/a', 200, null)).toBe(ISR_60);
  });
});
