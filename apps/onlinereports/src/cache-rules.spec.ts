import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import {
  cacheControlFor,
  ERROR_NO_STORE,
  ISR_60,
  NO_STORE,
  responseCacheControl,
} from './cache-rules';

const routesDir = join(__dirname, 'routes');

const routeFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap(entry => {
    const path = join(dir, entry);

    return statSync(path).isDirectory() ? routeFiles(path) : [path];
  });

const AUTHENTICATED_LOADER =
  /\b(profileRoute|subscriptionRoute|deactivatedSubscriptionsRoute|subscribeRouteLoader|loginRouteLoader)\b/;

const urlOf = (file: string) =>
  `/${relative(routesDir, file)
    .replace(/\.tsx?$/, '')
    .replace(/(^|\/)index$/, '')
    .replace(/\$\w+/g, 'some-id')}`;

describe('cacheControlFor', () => {
  // A route that reads the session dehydrates the reader's data into the HTML (migration doc §6.12).
  it('never stores a route whose loader reads the session', () => {
    const authenticated = routeFiles(routesDir)
      .filter(file => AUTHENTICATED_LOADER.test(readFileSync(file, 'utf8')))
      .map(urlOf);

    expect(authenticated).toEqual(
      expect.arrayContaining(['/login', '/mitmachen', '/profile'])
    );
    authenticated.forEach(pathname =>
      expect([pathname, cacheControlFor(pathname)]).toEqual([
        pathname,
        NO_STORE,
      ])
    );
  });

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

  // signup and search were getStaticProps / getServerSideProps, and next.config.js sent the 59 s window for both.
  it.each([
    '/',
    '/a/some-article',
    '/a',
    '/author',
    '/event',
    '/search',
    '/signup',
    '/newsletter',
    '/News.20.0.html',
    '/logins',
    '/apis',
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
