import { resolveRedirect } from './redirects';

const article = 'achtung-fertig-kerzenziehen';

describe('resolveRedirect', () => {
  // What bajour.ch (Next) answered on 2026-12-12.
  it.each([
    ['/profile/subscription', '', '/profile', 308],
    ['/profile/subscription', '?foo=bar', '/profile?foo=bar', 308],
    ['/home', '', '/', 307],
    ['/home', '?x=1', '/?x=1', 307],
    ['/HOME', '', '/', 307],
    [`/a/123/${article}`, '', `/a/${article}`, 307],
    [
      `/a/01a25fdb-0aa5-7b54-8656-48f7c054fe2f/${article}`,
      '',
      `/a/${article}`,
      307,
    ],
    ['/a/123/foo/bar', '', '/a/bar', 307],
    [`/A/123/${article}`, '', `/a/${article}`, 307],
    [`/a/preview/${article}`, '', `/a/${article}`, 307],
    ['/a/123/m%C3%BCnchen', '', '/a/m%C3%BCnchen', 307],
    ['/tag/Kurz-News', '', '/a/tag/Kurz-News', 307],
    ['/tag/Kurz-News', '?x=1', '/a/tag/Kurz-News?x=1', 307],
    ['/profile/dashboard', '', '/profile', 307],
    ['/profile/dashboard', '?jwt=abc', '/login?jwt=abc', 307],
    ['/profile/dashboard', '?jwt=', '/profile?jwt=', 307],
    ['/profile/dashboard', '?foo=bar', '/profile?foo=bar', 307],
    ['/member-uebersicht', '', '/mitmachen', 307],
    ['/goenner-uebersicht', '', '/mitmachen', 307],
    ['/spende', '', '/mitmachen', 307],
    ['/spende', '?x=1', '/mitmachen?x=1', 307],
    ['/unterstuetzen', '', '/mitmachen', 307],
  ])('sends %s%s to %s with %s', (pathname, search, location, status) => {
    expect(resolveRedirect(pathname, search)).toEqual({ location, status });
  });

  // Next's own canonicalisation, before any next.config.js rule.
  it.each([
    ['/a/', '', '/a'],
    ['/a/tag/Kurz-News/', '', '/a/tag/Kurz-News'],
    ['/author/', '?page=2', '/author?page=2'],
    ['/spende/', '', '/spende'],
    ['//spende', '', '/spende'],
    ['/a//slug', '', '/a/slug'],
  ])('drops the extra slashes of %s%s', (pathname, search, location) => {
    expect(resolveRedirect(pathname, search)).toEqual({
      location,
      status: 308,
    });
  });

  it.each([
    '/',
    `/a/${article}`,
    '/a/tag/Kurz-News',
    '/a/tag',
    `/a/idee/${article}`,
    '/a/tagx/foo',
    '/a/id/01a26505-af4f-7e72-9196-0a2656033f7a',
    '/tag',
    '/tag/a/b',
    '/profile',
    '/profile/dashboard/foo',
    '/profile/subscription/abc',
    '/mitmachen',
    '/spenden',
    '/homepage',
  ])('leaves %s alone', pathname => {
    expect(resolveRedirect(pathname, '')).toBeNull();
  });
});
