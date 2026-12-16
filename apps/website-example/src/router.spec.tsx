import { act, render, screen } from '@testing-library/react';
import { ComponentType, createElement } from 'react';

import { getRouter } from './router';

vi.mock('../../../libs/editor/app/src/index', () => ({
  EditorRoot: ({ basename }: { basename: string }) =>
    createElement('p', { 'data-testid': 'editor' }, basename),
}));

const foundRouteId = (pathname: string) =>
  getRouter().getMatchedRoutes(pathname)[2]?.id;

const editorSplat = () =>
  getRouter().routesById['/editor/$'].options.component as ComponentType;

describe('the editor mount', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    ['/editor', '/editor/$'],
    ['/editor/articles/edit/1', '/editor/$'],
    ['/editor/login/jwt/a.b.c', '/editor/$'],
  ])('hands %s to the editor', (pathname, routeId) => {
    expect(foundRouteId(pathname)).toBe(routeId);
  });

  it.each(['/Editor/articles', '/EDITOR'])(
    'leaves %s to the website, which would wrap it in the tenant shell',
    pathname => {
      expect(foundRouteId(pathname)).not.toBe('/editor/$');
    }
  );

  it('is client-only, never preloaded, never cached and never indexed', () => {
    const { options } = getRouter().routesById['/editor'];

    expect(options).toMatchObject({
      ssr: false,
      preload: false,
      caseSensitive: true,
    });
    expect(options.errorComponent).toBeDefined();
    expect(options.notFoundComponent).toBeDefined();
    expect(
      (options.headers as unknown as () => Record<string, string>)()
    ).toEqual({
      'cache-control': 'private, no-store',
      'x-robots-tag': 'noindex',
    });
  });

  it('runs the editor below /editor on the website host', async () => {
    vi.stubEnv('EDITOR_URL', 'https://editor-example.wepublish.cloud');

    render(createElement(editorSplat()));

    expect((await screen.findByTestId('editor')).textContent).toBe('/editor');
  });

  it('runs the editor at the root on the editor host', async () => {
    vi.stubEnv('EDITOR_URL', window.location.origin);

    render(createElement(editorSplat()));

    expect((await screen.findByTestId('editor')).textContent).toBe('/');
  });

  it('renders nothing of the editor on the server', async () => {
    vi.stubEnv('SSR', true);
    vi.resetModules();

    const { getRouter: getServerRouter } = await import('./router');

    render(
      createElement(
        getServerRouter().routesById['/editor/$'].options
          .component as ComponentType
      )
    );
    await act(() => new Promise(resolve => setTimeout(resolve, 50)));

    expect(screen.queryByTestId('editor')).toBeNull();
  });
});
