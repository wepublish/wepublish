import { areaOf } from './onlineArea';

describe('areaOf', () => {
  it.each([
    ['/articles', 'navbar.articles'],
    ['/articles/edit/abc', 'navbar.articles'],
    ['/articles/templates/edit/abc', 'navbar.articleTemplates'],
    ['/articles/paywalls', 'paywall.navbar'],
    ['/dashboard', 'navbar.dashboard'],
    ['/dashboard/apps', 'navbar.apps'],
    ['/block-content/styles/create', 'navbar.blocks.blockStyles'],
    ['/users/edit/abc', 'navbar.users'],
  ])('names %s by its menu entry', (pathname, area) => {
    expect(areaOf(pathname)).toBe(area);
  });

  it.each(['/', '/login', '/articlesx', '/unknown/articles'])(
    'names nothing for %s',
    pathname => {
      expect(areaOf(pathname)).toBe('');
    }
  );
});
