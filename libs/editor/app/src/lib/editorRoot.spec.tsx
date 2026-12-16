import { render, screen } from '@testing-library/react';
import { deleteCookie, setCookie } from 'cookies-next';
import { PropsWithChildren } from 'react';
import { registerLocale } from 'react-datepicker';

import { EditorRoot } from './editorRoot';
import { initI18N } from './i18n';

const { order, sessionProps, passThrough } = vi.hoisted(() => ({
  order: [] as string[],
  sessionProps: [] as unknown[],
  passThrough: ({ children }: PropsWithChildren) => children,
}));

vi.mock('./app', () => ({
  App: ({ basename }: { basename: string }) => {
    order.push('app');

    return <p data-testid="editor-app">{basename}</p>;
  },
}));

vi.mock('./wepublishLogin', () => ({
  captureWepublishLoginResult: () => order.push('capture'),
}));

vi.mock('./i18n', () => ({ i18n: {}, initI18N: vi.fn() }));

vi.mock('./commandPalette/editorCommandPalette', () => ({
  EditorCommandPaletteProvider: passThrough,
}));

vi.mock('react-i18next', () => ({
  I18nextProvider: passThrough,
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
  }),
}));

vi.mock('react-datepicker', () => ({
  registerLocale: vi.fn(),
  setDefaultLocale: vi.fn(),
}));

vi.mock('@wepublish/editor/api', async importActual => {
  const { ApolloClient, ApolloLink, InMemoryCache } =
    await import('@apollo/client');
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: ApolloLink.empty(),
  });

  return {
    ...(await importActual<typeof import('@wepublish/editor/api')>()),
    getApiClientV2: () => client,
  };
});

vi.mock('@wepublish/utils/website/session', () => ({
  SessionProvider: ({
    children,
    ...props
  }: PropsWithChildren<Record<string, unknown>>) => {
    sessionProps.push(props);

    return children;
  },
}));

vi.mock('@wepublish/ui/editor', () => ({
  AuthProvider: passThrough,
  FeaturesProvider: passThrough,
  FacebookProvider: passThrough,
  InstagramProvider: passThrough,
  TwitterProvider: passThrough,
}));

vi.mock('@wepublish/form/editor', async () => {
  const { createContext } =
    await vi.importActual<typeof import('react')>('react');

  return {
    CollabTransportContext: createContext(null),
    websocketTransport: vi.fn(),
  };
});

const session = {
  __typename: 'SessionWithTokenWithoutUser',
  token: 'editor-token',
  expiresAt: new Date('2030-01-01').toISOString(),
  createdAt: new Date('2026-01-01').toISOString(),
};

const dispatch = (type: string) => {
  const event = new Event(type, { cancelable: true });

  window.dispatchEvent(event);

  return event.defaultPrevented;
};

describe('EditorRoot', () => {
  afterEach(() => {
    deleteCookie('auth.editor-token');
    deleteCookie('auth.token');
    sessionProps.length = 0;
  });

  // first: start-up runs once per page, and clearMocks drops earlier calls
  it('starts i18n and the date locales once, however often it mounts', () => {
    render(<EditorRoot basename="/" />).unmount();
    render(<EditorRoot basename="/" />);

    expect(initI18N).toHaveBeenCalledTimes(1);
    expect(registerLocale).toHaveBeenCalledTimes(3);
  });

  it('renders the editor under the base path it is given', () => {
    render(<EditorRoot basename="/editor" />);

    expect(screen.getByTestId('editor-app')).toHaveTextContent('/editor');
  });

  it('reads the We.Publish login result before the router exists', () => {
    render(<EditorRoot basename="/" />);

    expect(order.indexOf('capture')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('capture')).toBeLessThan(order.indexOf('app'));
  });

  it('keeps the editor session under its own key, read before the first render', () => {
    setCookie('auth.token', JSON.stringify({ ...session, token: 'reader' }));
    setCookie('auth.editor-token', JSON.stringify(session));

    render(<EditorRoot basename="/" />);

    expect(sessionProps[0]).toEqual({
      storageKey: 'auth.editor-token',
      sessionToken: session,
      cookiePath: '/',
    });
  });

  it('keeps the editor session cookie below the editor under the website path', () => {
    render(<EditorRoot basename="/editor" />);

    expect(sessionProps[0]).toMatchObject({ cookiePath: '/editor' });
  });

  it('starts logged out without an editor session', () => {
    setCookie('auth.token', JSON.stringify(session));

    render(<EditorRoot basename="/" />);

    expect(sessionProps[0]).toEqual({
      storageKey: 'auth.editor-token',
      sessionToken: null,
      cookiePath: '/',
    });
  });

  it('keeps a file dropped next to an upload field from opening in the tab while mounted', () => {
    const { unmount } = render(<EditorRoot basename="/" />);

    expect(dispatch('dragover')).toBe(true);
    expect(dispatch('drop')).toBe(true);

    unmount();

    expect(dispatch('dragover')).toBe(false);
    expect(dispatch('drop')).toBe(false);
  });
});
