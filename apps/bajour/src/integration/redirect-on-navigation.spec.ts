import { isRedirect } from '@tanstack/react-router';

import { redirectOnNavigation } from './redirect-on-navigation';

const thrownFor = (href: string) => {
  try {
    redirectOnNavigation({ location: { href } });
  } catch (error) {
    return error;
  }

  return undefined;
};

describe('redirectOnNavigation', () => {
  it.each([
    ['/tag/Kultur', '/a/tag/Kultur', 307],
    [
      '/tag/Bullwinkels%20Blickwinkel',
      '/a/tag/Bullwinkels%20Blickwinkel',
      307,
    ],
    ['/home?x=1', '/?x=1', 307],
    ['/spende', '/mitmachen', 307],
    ['/a/123/foo', '/a/foo', 307],
    ['/a/', '/a', 308],
  ])(
    'sends a client-side navigation to %s on to %s',
    (href, location, statusCode) => {
      const thrown = thrownFor(href);

      expect(isRedirect(thrown)).toBe(true);
      expect(thrown).toMatchObject({ options: { href: location, statusCode } });
    }
  );

  it.each(['/', '/a/tag/Kultur', '/kooperation', '/a/some-article?page=2'])(
    'leaves %s alone',
    href => {
      expect(thrownFor(href)).toBeUndefined();
    }
  );
});
