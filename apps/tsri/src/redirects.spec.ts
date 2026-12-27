import { resolveRedirect } from './redirects';

const article = 'zuercher-stimmvolk-wird-ueber-entsorgungscoupons-entscheiden';

describe('resolveRedirect', () => {
  it.each([
    ['/profile/subscription', '', '/profile', 308],
    ['/profile/subscription', '?foo=bar', '/profile?foo=bar', 308],
    [`/a/123/${article}`, '', `/a/${article}`, 307],
    [
      `/a/01a25fdb-0aa5-7b54-8656-48f7c054fe2f/${article}`,
      '',
      `/a/${article}`,
      307,
    ],
    ['/a/123/foo/bar', '', '/a/bar', 307],
    ['/a/123/m%C3%BCnchen', '', '/a/m%C3%BCnchen', 307],
    ['/A/123/foo', '', '/a/foo', 307],
    ['/zh/rubrik/politik', '', '/a/tag/politik', 307],
    ['/zh/rubrik/politik', '?x=1', '/a/tag/politik?x=1', 307],
    ['/redaktion', '', '/author', 307],
    ['/redaktion', '?a=1&b=2', '/author?a=1&b=2', 307],
    ['/REDAKTION', '', '/author', 307],
    ['/agenda', '', '/event', 307],
    ['/account/profile', '', '/profile', 307],
    ['/account/subscriptions', '', '/profile', 307],
    [
      '/fluchtmigration-cricket',
      '?x=1',
      '/a/schnuppertraining-cricket-der-populaerste-sport-afghanistans?x=1',
      307,
    ],
    [
      '/fluchtmigration-podium-arbeitsmarkt',
      '',
      '/a/podium-wie-zugaenglich-ist-unser-arbeitsmarkt',
      307,
    ],
    [
      '/fluchtmigration-mitmachmarkt',
      '',
      '/a/mitmachmarkt-wo-kann-ich-mich-engagieren',
      307,
    ],
    ['/tipp', '', '/a/crowdfunding-tsueritipp', 307],
    ['/wohnen2025', '', '/a/save-the-date-fokus-wohnen-2025', 307],
  ])('sends %s%s to %s with %s', (pathname, search, location, status) => {
    expect(resolveRedirect(pathname, search)).toEqual({ location, status });
  });

  // Next's own canonicalisation, before any next.config.js rule.
  it.each([
    ['/a/', '', '/a'],
    ['/a/tag/politik/', '', '/a/tag/politik'],
    ['/author/', '?page=2', '/author?page=2'],
    ['/redaktion/', '', '/redaktion'],
    ['/A/', '', '/A'],
    ['//redaktion', '', '/redaktion'],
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
    '/a/tag/politik',
    '/a/tag',
    '/a/preview/foo',
    `/a/idee/${article}`,
    '/a/id/01a25fdb-0aa5-7b54-8656-48f7c054fe2f',
    '/zh/rubrik',
    '/zh/rubrik/a/b',
    '/redaktion/foo',
    '/account',
    '/author',
    '/profile/subscription/abc',
    '/mitmachen',
  ])('leaves %s alone', pathname => {
    expect(resolveRedirect(pathname, '')).toBeNull();
  });
});
