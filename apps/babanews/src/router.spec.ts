import { getRouter } from './router';

const foundRouteId = (pathname: string) =>
  getRouter().getMatchedRoutes(pathname)[2]?.id;

describe('getRouter', () => {
  it.each([
    ['/Profile', '/$slug'],
    ['/PROFILE', '/$slug'],
    ['/Mitmachen', '/$slug'],
    ['/LOGIN', '/$slug'],
    ['/Confirm-email', '/$slug'],
    ['/A', '/$slug'],
    ['/Profile/subscription/abc', '/$'],
  ])(
    'hands %s to the CMS fallback like Next, not to a cached route',
    (pathname, routeId) => {
      expect(foundRouteId(pathname)).toBe(routeId);
    }
  );

  it.each([
    ['/profile', '/profile/'],
    ['/login', '/login'],
    ['/editor/discountCodes', '/editor/$'],
    ['/404', '/404'],
  ])('still matches %s', (pathname, routeId) => {
    expect(foundRouteId(pathname)).toBe(routeId);
  });
});

describe('search params', () => {
  it('hands a numeric value to validateSearch as the string Next kept, not a number', () => {
    expect(getRouter().options.parseSearch('?q=2026&mail=1')).toEqual({
      q: '2026',
      mail: '1',
    });
  });
});
