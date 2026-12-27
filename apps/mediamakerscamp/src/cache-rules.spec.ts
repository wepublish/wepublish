import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import {
  cacheControlFor,
  ERROR_NO_STORE,
  ISR_60,
  NO_STORE,
  responseCacheControl,
} from './cache-rules';

const routeFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap(entry => {
    const path = join(dir, entry);

    return statSync(path).isDirectory() ? routeFiles(path) : [path];
  });

const SESSION_LOADERS =
  /\b(profileRoute|subscriptionRoute|deactivatedSubscriptionsRoute|subscribeRouteLoader|loginRouteLoader)\b/;

// A route that dehydrates the reader's session into its HTML must never be cached (migration doc §6.12).
const sessionRoutes = routeFiles(join(__dirname, 'routes'))
  .map(file => readFileSync(file, 'utf8'))
  .filter(source => SESSION_LOADERS.test(source))
  .map(source => source.match(/createFileRoute\('([^']+)'\)/)?.[1] ?? '')
  .map(path => path.replace(/\$\w+/g, 'some-id').replace(/(.)\/$/, '$1'));

describe('routes that read the session', () => {
  it('are all found', () => {
    expect(sessionRoutes.sort()).toEqual([
      '/login',
      '/mitmachen',
      '/profile',
      '/profile/subscription/deactivated',
      '/profile/subscription/some-id',
    ]);
  });

  it.each(sessionRoutes)('never stores %s', pathname => {
    expect(cacheControlFor(pathname)).toBe(NO_STORE);
  });
});

describe('cacheControlFor', () => {
  // What next.config.js sent as no-store: the reader's own data, a token in the address, or an api route.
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

  // /signup was getStaticProps and /search getServerSideProps; next.config.js sent the window for both.
  it.each([
    '/',
    '/teilnahme',
    '/a/some-article',
    '/a',
    '/author',
    '/author/olga-baranova',
    '/event',
    '/signup',
    '/search',
    '/logins',
    '/apis',
    '/mitmachen-jetzt',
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
    expect(responseCacheControl('/login', 302, null)).toBe(NO_STORE);
    expect(responseCacheControl('/a', 200, null)).toBe(ISR_60);
  });
});
