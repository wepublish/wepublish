import { localeOfPath, localizeHref, toLocale, toPublicPath } from './locale';

describe('locale', () => {
  it.each([
    ['de', 'de'],
    ['fr', 'fr'],
    ['default', 'default'],
    ['DE', 'de'],
    ['en', undefined],
    ['a', undefined],
    [undefined, undefined],
  ])('reads the locale of the segment "%s" as %s', (segment, locale) => {
    expect(toLocale(segment)).toBe(locale);
  });

  it.each([
    ['/fr', 'fr'],
    ['/fr/a/vision', 'fr'],
    ['/de/', 'de'],
    ['/Fr/start', 'fr'],
    ['/default/start', 'default'],
    ['/', 'default'],
    ['/start', 'default'],
    ['/french/start', 'default'],
  ])('takes %s as a page in %s', (pathname, locale) => {
    expect(localeOfPath(pathname)).toBe(locale);
  });

  it.each([
    ['/default', '/'],
    ['/default/a/vision', '/a/vision'],
    ['/de/a/vision', '/de/a/vision'],
    ['/defaults', '/defaults'],
    ['/', '/'],
  ])('shows the router path %s as %s', (pathname, address) => {
    expect(toPublicPath(pathname)).toBe(address);
  });

  // next/link: a path without a language gets the one of the page, the other links stay.
  it.each([
    ['/a/vision', 'fr', '/fr/a/vision'],
    ['/', 'fr', '/fr'],
    ['/?page=2', 'de', '/de?page=2'],
    ['/author#team', 'de', '/de/author#team'],
    ['/a/vision', 'default', '/default/a/vision'],
    ['/de/start', 'fr', '/de/start'],
    ['/fr', 'de', '/fr'],
    ['/api/health', 'fr', '/api/health'],
    ['mailto:info@wepublish.ch', 'fr', 'mailto:info@wepublish.ch'],
    ['https://bajour.ch/', 'fr', 'https://bajour.ch/'],
    ['#top', 'fr', '#top'],
    [undefined, 'fr', undefined],
  ])('links %s on a page in %s to %s', (href, locale, localized) => {
    expect(localizeHref(href, locale)).toBe(localized);
  });
});
