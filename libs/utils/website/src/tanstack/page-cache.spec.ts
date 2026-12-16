// @vitest-environment node
import { createStartPageCache } from './page-cache';

const ISR_60 =
  'public, max-age=59, s-maxage=60, stale-while-revalidate=604800, stale-if-error=86400';

class FakeClock {
  time = 1_800_000_000_000;

  now = () => this.time;
  perfNow = () => this.time + 0.25;

  advance(ms: number) {
    this.time += ms;
  }
}

/**
 * The adapter renders in the background on a stale hit. Tests hand it a
 * `waitUntil` that collects those promises so they can be awaited instead of
 * raced.
 */
const collector = () => {
  const pending: Promise<unknown>[] = [];

  return {
    waitUntil: (promise: Promise<unknown>) => {
      pending.push(promise);
    },
    settled: () => Promise.all(pending.splice(0)),
  };
};

const document = (url: string, init: RequestInit = {}) =>
  new Request(url, { headers: { accept: 'text/html' }, ...init });

const html = (body: string, init: ResponseInit = {}) =>
  new Response(body, {
    headers: { 'content-type': 'text/html; charset=utf-8', ...init.headers },
    status: init.status ?? 200,
  });

const setup = (
  render: (request: Request) => Response | Promise<Response>,
  clock = new FakeClock()
) => {
  const { waitUntil, settled } = collector();
  const calls: string[] = [];
  const withPageCache = createStartPageCache({
    env: {},
    buildId: 'build-test',
    clock,
    waitUntil,
  });

  const fetch = withPageCache(request => {
    calls.push(new URL(request.url).pathname);

    return render(request);
  });

  return { fetch, calls, clock, settled };
};

describe('createStartPageCache', () => {
  it('renders a document once and serves the stored copy afterwards', async () => {
    const { fetch, calls, settled } = setup(() =>
      html('<p>one</p>', { headers: { 'cache-control': ISR_60 } })
    );

    const first = await fetch(document('https://site.test/a/one'));
    await settled();
    const second = await fetch(document('https://site.test/a/one'));

    expect(await first.text()).toBe('<p>one</p>');
    expect(await second.text()).toBe('<p>one</p>');
    expect(second.headers.get('x-page-cache')).toBe('HIT');
    expect(calls).toEqual(['/a/one']);
  });

  it('serves the stale copy and re-renders in the background once the window passes', async () => {
    let body = 'one';
    const clock = new FakeClock();
    const { fetch, calls, settled } = setup(
      () => html(`<p>${body}</p>`, { headers: { 'cache-control': ISR_60 } }),
      clock
    );

    await fetch(document('https://site.test/a/one'));
    await settled();
    clock.advance(61_000);
    body = 'two';

    const stale = await fetch(document('https://site.test/a/one'));
    await settled();
    const regenerated = await fetch(document('https://site.test/a/one'));

    expect(await stale.text()).toBe('<p>one</p>');
    expect(stale.headers.get('x-page-cache')).toBe('STALE');
    expect(await regenerated.text()).toBe('<p>two</p>');
    expect(regenerated.headers.get('x-page-cache')).toBe('HIT');
    expect(calls).toEqual(['/a/one', '/a/one']);
  });

  it('never stores a response the cache headers forbid storing', async () => {
    const { fetch, calls, settled } = setup(() =>
      html('<p>private</p>', { headers: { 'cache-control': 'no-store' } })
    );

    await fetch(document('https://site.test/profile'));
    await settled();
    await fetch(document('https://site.test/profile'));

    expect(calls).toEqual(['/profile', '/profile']);
  });

  it('never stores a response that sets a cookie', async () => {
    const { fetch, calls, settled } = setup(() =>
      html('<p>session</p>', {
        headers: { 'cache-control': ISR_60, 'set-cookie': 'token=abc' },
      })
    );

    await fetch(document('https://site.test/'));
    await settled();
    await fetch(document('https://site.test/'));

    expect(calls).toEqual(['/', '/']);
  });

  it('leaves everything that is not a document request alone', async () => {
    const { fetch, calls, settled } = setup(() =>
      html('<p>one</p>', { headers: { 'cache-control': ISR_60 } })
    );

    await fetch(document('https://site.test/a/one', { method: 'POST' }));
    await fetch(document('https://site.test/rss.xml'));
    await fetch(new Request('https://site.test/a/one'));
    await settled();
    await fetch(document('https://site.test/a/one'));

    expect(calls).toEqual(['/a/one', '/rss.xml', '/a/one', '/a/one']);
  });

  // The key has no host, and `/editor/login/jwt/<jwt>` would be stored with the token in its key.
  it('never serves or stores the editor, under /editor or on its host', async () => {
    vi.stubEnv('EDITOR_URL', 'https://editor-site.test');
    vi.stubEnv('WEBSITE_URL', 'https://site.test');

    const { fetch, calls, settled } = setup(() =>
      html('<p>one</p>', { headers: { 'cache-control': ISR_60 } })
    );

    await fetch(document('https://site.test/'));
    await settled();
    const onEditorHost = await fetch(document('https://editor-site.test/'));
    await fetch(document('https://site.test/editor/login/jwt/a.b.c'));
    await settled();
    await fetch(document('https://site.test/editor/login/jwt/a.b.c'));

    vi.unstubAllEnvs();

    expect(onEditorHost.headers.get('x-page-cache')).toBeNull();
    expect(calls).toEqual([
      '/',
      '/',
      '/editor/login/jwt/a.b.c',
      '/editor/login/jwt/a.b.c',
    ]);
  });

  // The router's own 307 for /editor/... on the editor host, or a tenant cache rule, must not make it public.
  it('answers every editor response private, no-store', async () => {
    vi.stubEnv('EDITOR_URL', 'https://editor-site.test');

    const { fetch } = setup(
      () =>
        new Response(null, {
          status: 307,
          headers: { location: '/articles', 'cache-control': ISR_60 },
        })
    );

    const redirect = await fetch(
      document('https://editor-site.test/editor/articles')
    );
    const underPath = await fetch(
      document('https://site.test/editor/articles')
    );
    const website = await fetch(document('https://site.test/articles'));

    vi.unstubAllEnvs();

    expect(redirect.status).toBe(307);
    expect(redirect.headers.get('location')).toBe('/articles');
    expect(redirect.headers.get('cache-control')).toBe('private, no-store');
    expect(underPath.headers.get('cache-control')).toBe('private, no-store');
    expect(website.headers.get('cache-control')).toBe(ISR_60);
  });

  /**
   * A client-side navigation fetches a server function payload instead of
   * HTML, so those are cacheable — but only the content loaders opt in. The
   * authenticated ones stay `no-store`, and getting that backwards would
   * serve one reader's profile to the next.
   */
  it('stores a server function payload that opted into caching', async () => {
    const { fetch, calls, settled } = setup(
      () =>
        new Response('{"apollo":{}}', {
          headers: {
            'content-type': 'application/json',
            'cache-control': ISR_60,
          },
        })
    );

    const url = 'https://site.test/_serverFn/loadArticle?slug=one';

    await fetch(new Request(url));
    await settled();
    const second = await fetch(new Request(url));

    expect(second.headers.get('x-page-cache')).toBe('HIT');
    expect(calls).toEqual(['/_serverFn/loadArticle']);
  });

  it('never stores an authenticated server function payload', async () => {
    const { fetch, calls, settled } = setup(
      () =>
        new Response('{"me":{"email":"reader@example.com"}}', {
          headers: {
            'content-type': 'application/json',
            'cache-control': 'no-store',
          },
        })
    );

    const url = 'https://site.test/_serverFn/loadProfile';

    await fetch(new Request(url));
    await settled();
    const second = await fetch(new Request(url));

    expect(second.headers.get('x-page-cache')).toBeNull();
    expect(calls).toEqual(['/_serverFn/loadProfile', '/_serverFn/loadProfile']);
  });

  it('re-renders a stale server function payload in the background', async () => {
    const clock = new FakeClock();
    let body = 'first';
    const { fetch, calls, settled } = setup(
      () =>
        new Response(body, {
          headers: {
            'content-type': 'application/json',
            'cache-control': ISR_60,
          },
        }),
      clock
    );

    const url = 'https://site.test/_serverFn/loadArticle?slug=one';

    await fetch(new Request(url));
    await settled();

    clock.advance(61_000);
    body = 'second';

    const stale = await fetch(new Request(url));
    await settled();

    expect(stale.headers.get('x-page-cache')).toBe('STALE');
    expect(await stale.text()).toBe('first');
    expect(calls).toEqual(['/_serverFn/loadArticle', '/_serverFn/loadArticle']);

    const fresh = await fetch(new Request(url));

    expect(await fresh.text()).toBe('second');
  });

  it('keys a server function payload by its arguments', async () => {
    const { fetch, calls, settled } = setup(
      request =>
        new Response(new URL(request.url).search, {
          headers: {
            'content-type': 'application/json',
            'cache-control': ISR_60,
          },
        })
    );

    await fetch(new Request('https://site.test/_serverFn/loadArticle?slug=a'));
    await settled();
    const other = await fetch(
      new Request('https://site.test/_serverFn/loadArticle?slug=b')
    );

    expect(await other.text()).toBe('?slug=b');
    expect(calls).toEqual(['/_serverFn/loadArticle', '/_serverFn/loadArticle']);
  });

  it('drops a stored page once revalidation finds it unpublished', async () => {
    let status = 200;
    const clock = new FakeClock();
    const { fetch, calls, settled } = setup(
      () =>
        status === 200 ?
          html('<p>one</p>', { headers: { 'cache-control': ISR_60 } })
        : html('<p>gone</p>', {
            status: 404,
            headers: { 'cache-control': 'no-store' },
          }),
      clock
    );

    await fetch(document('https://site.test/a/one'));
    await settled();
    clock.advance(61_000);
    status = 404;

    // The stale copy is still served while the revalidation discovers the 404.
    const stale = await fetch(document('https://site.test/a/one'));
    await settled();
    const afterwards = await fetch(document('https://site.test/a/one'));

    expect(stale.status).toBe(200);
    expect(afterwards.status).toBe(404);
    expect(calls).toEqual(['/a/one', '/a/one', '/a/one']);
  });

  it('replays the status and the stored headers but not the transfer headers', async () => {
    const { fetch, settled } = setup(() =>
      html('<p>one</p>', {
        status: 200,
        headers: {
          'cache-control': ISR_60,
          'content-length': '10',
          link: '</_build/app.js>; rel=preload',
        },
      })
    );

    await fetch(document('https://site.test/a/one'));
    await settled();
    const replayed = await fetch(document('https://site.test/a/one'));

    expect(replayed.status).toBe(200);
    expect(replayed.headers.get('content-type')).toBe(
      'text/html; charset=utf-8'
    );
    expect(replayed.headers.get('cache-control')).toBe(ISR_60);
    expect(replayed.headers.get('link')).toBe('</_build/app.js>; rel=preload');
    expect(replayed.headers.get('content-length')).toBeNull();
  });

  it('keeps the query string out of the article path but inside the cache key', async () => {
    const { fetch, calls, settled } = setup(() =>
      html('<p>page</p>', { headers: { 'cache-control': ISR_60 } })
    );

    await fetch(document('https://site.test/a?page=1'));
    await fetch(document('https://site.test/a?page=2'));
    await settled();
    await fetch(document('https://site.test/a?page=1'));

    expect(calls).toEqual(['/a', '/a']);
  });

  it('lets a failing render through without storing anything', async () => {
    let fail = true;
    const { fetch, calls, settled } = setup(() => {
      if (fail) {
        throw new Error('api down');
      }

      return html('<p>one</p>', { headers: { 'cache-control': ISR_60 } });
    });

    await expect(fetch(document('https://site.test/a/one'))).rejects.toThrow(
      'api down'
    );
    fail = false;
    await fetch(document('https://site.test/a/one'));
    await settled();

    expect(calls).toEqual(['/a/one', '/a/one']);
  });

  describe('the revalidation window', () => {
    const NEXT_HEADER = 'public, max-age=59, s-maxage=59, stale-if-error=86400';
    const STATIC_ARTICLE = {
      'cache-control': NEXT_HEADER,
      'x-page-cache-revalidate': '3600',
    };

    it('stores against the content window, not the s-maxage the edge sees', async () => {
      const clock = new FakeClock();
      const { fetch, settled } = setup(
        () =>
          html('<p>live</p>', {
            headers: {
              'cache-control': NEXT_HEADER,
              'x-page-cache-revalidate': '10',
            },
          }),
        clock
      );

      await fetch(document('https://site.test/a/live'));
      await settled();
      clock.advance(11_000);
      const second = await fetch(document('https://site.test/a/live'));

      expect(second.headers.get('x-page-cache')).toBe('STALE');
    });

    it('sends the Next header and nothing else, fresh or replayed', async () => {
      const { fetch, settled } = setup(() =>
        html('<p>one</p>', { headers: STATIC_ARTICLE })
      );

      const fresh = await fetch(document('https://site.test/a/one'));
      await settled();
      const replayed = await fetch(document('https://site.test/a/one'));

      for (const response of [fresh, replayed]) {
        expect(response.headers.get('cache-control')).toBe(NEXT_HEADER);
        expect(response.headers.has('x-page-cache-revalidate')).toBe(false);
        expect(response.headers.has('cloudflare-cdn-cache-control')).toBe(
          false
        );
      }
    });

    it('strips the window from requests the cache does not handle', async () => {
      const { fetch } = setup(() =>
        html('<p>one</p>', { headers: STATIC_ARTICLE })
      );

      const response = await fetch(new Request('https://site.test/a/one'));

      expect(response.headers.get('cache-control')).toBe(NEXT_HEADER);
      expect(response.headers.has('x-page-cache-revalidate')).toBe(false);
    });
  });
});
