// @vitest-environment node
import {
  ARCHIVE_ORIGIN,
  resolveLegacyRedirect,
  resolveRedirect,
} from './redirects';

const archiveAnswering = (status: number, body = '') =>
  vi.fn<typeof fetch>(async () => new Response(body, { status }));

const OLD_HOMEPAGE =
  '<html><title>ONLINEREPORTS | News, Stories, Reportagen aus Basel, Nordwestschweiz</title></html>';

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
    ['/a/tag/Politik/', '', '/a/tag/Politik'],
    ['/author/', '?page=2', '/author?page=2'],
    ['/bestellen.10.0.html/', '', '/bestellen.10.0.html'],
    ['//a', '', '/a'],
    ['/a//b', '', '/a/b'],
  ])('drops the extra slashes of %s%s', (pathname, search, location) => {
    expect(resolveRedirect(pathname, search)).toEqual({
      location,
      status: 308,
    });
  });

  it.each([
    '/',
    '/a/gezaenk-in-der-baselbieter-mitte-marcel-zimmermann-verlaesst-partei',
    '/a/tag/Politik',
    '/profile',
    '/profile/subscription/abc',
    '/mitmachen',
    '/News.20.0.html',
  ])('leaves %s alone', pathname => {
    expect(resolveRedirect(pathname, '')).toBeNull();
  });
});

describe('resolveLegacyRedirect', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it.each([
    ['/bestellen.10.0.html', '/newsletter'],
    ['/Gelesen-gedacht.21.0.html', '/a/tag/Gelesen%20&%20gedacht'],
    [
      '/News.117+M5dafe69e252.0.html',
      '/a/komitee-lanciert-abstimmungskampagne-gegen-birsigpark-in-binningen',
    ],
  ])('sends the mapped %s to %s with a 301', async (pathname, location) => {
    const fetchArchive = archiveAnswering(200);

    expect(await resolveLegacyRedirect(pathname, fetchArchive)).toEqual({
      location,
      status: 301,
    });
    expect(fetchArchive).not.toHaveBeenCalled();
  });

  it('matches the map on the raw path, as the old proxy did', async () => {
    const fetchArchive = archiveAnswering(200, '<title>Artikel</title>');

    expect(
      await resolveLegacyRedirect(
        '/News.117%2BM5dafe69e252.0.html',
        fetchArchive
      )
    ).toEqual({
      location: `${ARCHIVE_ORIGIN}/News.117%2BM5dafe69e252.0.html`,
      status: 302,
    });
  });

  it('sends any other old page to the archive with a 302', async () => {
    const fetchArchive = archiveAnswering(200, '<title>Artikel</title>');

    expect(
      await resolveLegacyRedirect('/News.117+M5abc.0.html', fetchArchive)
    ).toEqual({
      location: `${ARCHIVE_ORIGIN}/News.117+M5abc.0.html`,
      status: 302,
    });
    expect(fetchArchive).toHaveBeenCalledWith(
      `${ARCHIVE_ORIGIN}/News.117+M5abc.0.html`,
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
  });

  it.each([
    ['the archive does not know the page', archiveAnswering(404)],
    [
      'the archive answers with its homepage',
      archiveAnswering(200, OLD_HOMEPAGE),
    ],
    [
      'the archive cannot be reached',
      vi.fn<typeof fetch>(async () => {
        throw new Error('timeout');
      }),
    ],
  ])('leaves it to the 404 page when %s', async (_, fetchArchive) => {
    expect(await resolveLegacyRedirect('/foo.html', fetchArchive)).toBeNull();
  });

  it.each([
    '/foohtml',
    '/foo.HTML',
    '/a/../foo.html',
    '/a//foo.html',
    '/http%3A%2F%2Fevil.com%2Fx.html',
    '/not-valid-%40.html',
    '/%E0%A4%A.html',
    '/a/gezaenk-in-der-baselbieter-mitte',
  ])('never asks the archive about %s', async pathname => {
    const fetchArchive = archiveAnswering(200);

    expect(await resolveLegacyRedirect(pathname, fetchArchive)).toBeNull();
    expect(fetchArchive).not.toHaveBeenCalled();
  });
});
