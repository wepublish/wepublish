import { getRouter } from './router';

const EDITOR = 'https://editor-wepublish.wepublish.cloud';
const WEBSITE = 'https://wepublish.ch';

const rewrite = (direction: 'input' | 'output', href: string) => {
  const url = getRouter().options.rewrite?.[direction]?.({
    url: new URL(href),
  });

  return url ? new URL(url).pathname : undefined;
};

// Locale first, and the editor host's /articles would become /default/articles before the editor sees it.
describe('the router rewrite', () => {
  beforeEach(() => {
    vi.stubEnv('EDITOR_URL', EDITOR);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    [`${EDITOR}/`, '/editor'],
    [`${EDITOR}/articles`, '/editor/articles'],
    [`${WEBSITE}/editor/articles`, '/editor/articles'],
    [`${WEBSITE}/articles`, '/default/articles'],
  ])('routes %s as %s', (href, path) => {
    expect(rewrite('input', href)).toBe(path);
  });

  it.each([
    [`${EDITOR}/editor/articles`, '/articles'],
    [`${WEBSITE}/editor/articles`, '/editor/articles'],
    [`${WEBSITE}/default/articles`, '/articles'],
  ])('links %s as %s', (href, address) => {
    expect(rewrite('output', href)).toBe(address);
  });
});
