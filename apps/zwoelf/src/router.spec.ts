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
    ['/Welcome', '/$slug'],
    ['/Code/abc', '/$'],
    ['/A', '/$slug'],
    ['/Profile/gift-codes', '/$'],
    ['/Profile/subscription/abc', '/$'],
  ])(
    'hands %s to the CMS fallback like Next, not to a cached route',
    (pathname, routeId) => {
      expect(foundRouteId(pathname)).toBe(routeId);
    }
  );

  it.each([
    ['/profile', '/profile/'],
    ['/profile/gift-codes', '/profile/gift-codes'],
    ['/login', '/login'],
    ['/editor/discountCodes', '/editor/$'],
  ])('still matches %s', (pathname, routeId) => {
    expect(foundRouteId(pathname)).toBe(routeId);
  });
});

describe('search params', () => {
  it('hands a numeric value to validateSearch as the string Next kept, not a number', () => {
    expect(
      getRouter().options.parseSearch('?discountCode=12345&mail=1')
    ).toEqual({
      discountCode: '12345',
      mail: '1',
    });
  });
});
