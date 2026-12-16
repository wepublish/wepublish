import {
  editorRewrite,
  isEditorHost,
  isEditorPath,
  isEditorRequest,
} from './editor-host';

const EDITOR = 'https://editor-site.wepublish.cloud';
const WEBSITE = 'https://site.ch';

const input = (href: string) =>
  editorRewrite.input({ url: new URL(href) }).pathname;

const output = (href: string) =>
  editorRewrite.output({ url: new URL(href) }).pathname;

describe('the editor host', () => {
  beforeEach(() => {
    vi.stubEnv('EDITOR_URL', EDITOR);
    vi.stubEnv('WEBSITE_URL', WEBSITE);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('isEditorHost', () => {
    it('is the host EDITOR_URL names', () => {
      expect(isEditorHost(new URL(`${EDITOR}/articles`))).toBe(true);
      expect(isEditorHost(new URL(`${WEBSITE}/articles`))).toBe(false);
    });

    it('is never the website, even when EDITOR_URL is its /editor path', () => {
      vi.stubEnv('EDITOR_URL', `${WEBSITE}/editor`);

      expect(isEditorHost(new URL(`${WEBSITE}/`))).toBe(false);
      expect(isEditorHost(new URL(`${WEBSITE}/editor`))).toBe(false);
    });

    // The browser's WEBSITE_URL falls back to the request host, the server's may be unset.
    it('decides from EDITOR_URL alone, whatever WEBSITE_URL says', () => {
      vi.stubEnv('WEBSITE_URL', '');
      expect(isEditorHost(new URL(`${EDITOR}/articles`))).toBe(true);

      vi.stubEnv('WEBSITE_URL', EDITOR);
      expect(isEditorHost(new URL(`${EDITOR}/articles`))).toBe(true);
    });

    it('compares the port too', () => {
      vi.stubEnv('EDITOR_URL', 'http://localhost:4201');

      expect(isEditorHost(new URL('http://localhost:4201/'))).toBe(true);
      expect(isEditorHost(new URL('http://localhost:4200/'))).toBe(false);
    });

    it.each(['', 'https://site.ch/editor', 'https://editor.site.ch'])(
      'keeps the old editor-<app> and editor.<domain> hosts as editor hosts when EDITOR_URL is %j',
      editorUrl => {
        vi.stubEnv('EDITOR_URL', editorUrl);

        expect(
          isEditorHost(new URL('https://editor-hauptstadt.wepublish.cloud/'))
        ).toBe(true);
        expect(
          isEditorHost(new URL('https://editor-review3.wepublish.works/'))
        ).toBe(true);
        expect(isEditorHost(new URL('https://editor.site.ch/'))).toBe(true);
        expect(isEditorHost(new URL(`${WEBSITE}/`))).toBe(false);
        expect(isEditorHost(new URL('https://editorial.site.ch/'))).toBe(false);
      }
    );

    it('survives a broken EDITOR_URL', () => {
      vi.stubEnv('EDITOR_URL', 'not a url');

      expect(isEditorHost(new URL(`${WEBSITE}/`))).toBe(false);
    });
  });

  describe('isEditorPath', () => {
    it.each([
      ['/editor', true],
      ['/editor/', true],
      ['/editor/articles/edit/1', true],
      ['/editorial', false],
      ['/a/editor', false],
      ['/', false],
    ])('%s is an editor path: %s', (pathname, expected) => {
      expect(isEditorPath(pathname)).toBe(expected);
    });
  });

  describe('isEditorRequest', () => {
    it.each([
      [`${EDITOR}/articles`, true],
      [`${EDITOR}/editor/articles`, true],
      [`${WEBSITE}/editor`, true],
      [`${WEBSITE}/editor/login/jwt/a.b.c`, true],
      [`${WEBSITE}/editorial`, false],
      [`${WEBSITE}/Editor/articles`, false],
      [`${WEBSITE}/`, false],
    ])('%s is answered by the editor: %s', (href, expected) => {
      expect(isEditorRequest(new Request(href))).toBe(expected);
    });
  });

  describe('editorRewrite', () => {
    it.each([
      ['/', '/editor'],
      ['/articles/edit/1', '/editor/articles/edit/1'],
      ['/login/jwt/eyJh.eyJz.c2ln', '/editor/login/jwt/eyJh.eyJz.c2ln'],
      ['/editor/articles', '/editor/articles'],
      ['/api/cookie', '/api/cookie'],
      ['/api/health', '/api/health'],
      ['/_serverFn/abc', '/_serverFn/abc'],
      ['/_build/assets/main.js', '/_build/assets/main.js'],
      ['/assets/logo.svg', '/assets/logo.svg'],
      ['/favicon.ico', '/favicon.ico'],
      ['/robots.txt', '/robots.txt'],
    ])('answers %s on the editor host with %s', (pathname, internal) => {
      expect(input(`${EDITOR}${pathname}`)).toBe(internal);
    });

    it('keeps the query when it moves a path under /editor', () => {
      expect(
        editorRewrite.input({ url: new URL(`${EDITOR}/users?q=a`) }).href
      ).toBe(`${EDITOR}/editor/users?q=a`);
    });

    it.each([
      ['/editor', '/'],
      ['/editor/articles', '/articles'],
    ])('links %s as %s on the editor host', (internal, pathname) => {
      expect(output(`${EDITOR}${internal}`)).toBe(pathname);
    });

    it('leaves the website host alone in both directions', () => {
      expect(input(`${WEBSITE}/articles`)).toBe('/articles');
      expect(output(`${WEBSITE}/editor/articles`)).toBe('/editor/articles');
    });
  });
});
