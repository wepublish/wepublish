import { localeRewrite, toInternalPath } from './locale-rewrite';

const rewrite = (direction: 'input' | 'output', path: string) =>
  localeRewrite[direction]({ url: new URL(path, 'https://wepublish.ch') })
    .pathname;

describe('locale rewrite', () => {
  it.each([
    ['/', '/default'],
    ['/start', '/default/start'],
    ['/a/vision', '/default/a/vision'],
    ['/xx/start', '/default/xx/start'],
    ['/de', '/de'],
    ['/de/start', '/de/start'],
    ['/fr/a/vision', '/fr/a/vision'],
    ['/DE/start', '/DE/start'],
    ['/default/start', '/default/start'],
    ['/api/health', '/api/health'],
    ['/api/sitemap/pages', '/api/sitemap/pages'],
    ['/sitemap/pages', '/sitemap/pages'],
    ['/_serverFn/abc', '/_serverFn/abc'],
    ['/rss.xml', '/rss.xml'],
    ['/atom.xml', '/atom.xml'],
    ['/feed.json', '/feed.json'],
    ['/sitemap.xml', '/sitemap.xml'],
    ['/llms.txt', '/llms.txt'],
    ['/de/llms.txt', '/llms.txt'],
    ['/fr/llms.txt', '/llms.txt'],
    ['/de/sitemap.xml', '/de/sitemap.xml'],
    ['/de/api/health', '/de/api/health'],
    ['/apiary', '/default/apiary'],
    ['/editor', '/editor'],
    ['/editor/articles', '/editor/articles'],
    ['/editorial', '/default/editorial'],
  ])('routes the address %s as %s', (address, path) => {
    expect(toInternalPath(address)).toBe(path);
    expect(rewrite('input', address)).toBe(path);
  });

  it.each([
    ['/default', '/'],
    ['/default/a/vision', '/a/vision'],
    ['/de', '/de'],
    ['/fr/start', '/fr/start'],
    ['/api/health', '/api/health'],
    ['/editor/articles', '/editor/articles'],
  ])('links the route %s as %s', (path, address) => {
    expect(rewrite('output', path)).toBe(address);
  });

  // The server compares the address with what the router builds back from it.
  it.each(['/', '/start', '/de', '/de/a/vision', '/fr/author/karl-merkli'])(
    'builds %s back unchanged',
    address => {
      expect(rewrite('output', rewrite('input', address))).toBe(address);
    }
  );
});
