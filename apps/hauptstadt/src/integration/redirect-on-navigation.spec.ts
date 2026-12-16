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
    ['/p/abo', '/abo'],
    ['/abo', '/mitmachen'],
    ['/page/unsere-etikette', '/unsere-etikette'],
    ['/l/etikette', '/unsere-etikette'],
    ['/profile/subscription?foo=bar', '/profile?foo=bar'],
    ['/a/123/foo', '/a/foo'],
    ['/a/', '/a'],
  ])('sends a client-side navigation to %s on to %s', (href, location) => {
    const thrown = thrownFor(href);

    expect(isRedirect(thrown)).toBe(true);
    expect(thrown).toMatchObject({
      options: { href: location, statusCode: 308 },
    });
  });

  it.each([
    '/',
    '/mitmachen',
    '/a/tag/politik',
    '/a/some-article?articleId=abc',
    '/profile/subscription/abc',
    '/editor',
    '/editor/articles/edit/abc',
  ])('leaves %s alone', href => {
    expect(thrownFor(href)).toBeUndefined();
  });
});
