import '@testing-library/jest-dom/vitest';

import { render, screen } from '@testing-library/react';
import { SessionTokenContext } from '@wepublish/authentication/website/session';
import { EditorAuthTokenStorageKey } from '@wepublish/editor/api';
import { deleteCookie, setCookie } from 'cookies-next';
import { ContextType, ReactNode, useContext } from 'react';

import { AuthContext, AuthProvider } from './authContext';

const meQueryMock = vi.fn();
const refetch = vi.fn().mockResolvedValue({});

let pageVisible = true;

const operationName = (document: unknown) =>
  (document as { definitions?: { name?: { value?: string } }[] })
    ?.definitions?.[0]?.name?.value;

vi.mock('@apollo/client/react', async importOriginal => {
  const actual = (await importOriginal()) as Record<string, unknown>;

  return {
    ...actual,
    useQuery: (document: unknown, options?: unknown) =>
      operationName(document) === 'Me' ?
        meQueryMock(options)
      : (actual.useQuery as (...args: unknown[]) => unknown)(document, options),
  };
});

vi.mock('react-page-visibility', () => ({
  usePageVisibility: () => pageVisible,
}));

const me = { email: 'karl@wepublish.ch', roles: [] };

const withSession = (children: ReactNode, hasToken = true) => (
  <SessionTokenContext.Provider value={[null, hasToken, vi.fn()]}>
    {children}
  </SessionTokenContext.Provider>
);

const onSession =
  vi.fn<(session: ContextType<typeof AuthContext>['session']) => void>();
const lastSession = () => onSession.mock.lastCall?.[0];

const SessionConsumer = () => {
  onSession(useContext(AuthContext).session);

  return <div>Editor</div>;
};

const meQuery = (overrides: Record<string, unknown>) => {
  meQueryMock.mockReturnValue({
    data: { me },
    loading: false,
    error: undefined,
    refetch,
    ...overrides,
  });
};

describe('AuthProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pageVisible = true;
    meQuery({});
  });

  afterEach(() => deleteCookie(EditorAuthTokenStorageKey));

  it('should render nothing while the session is loading for the first time', () => {
    meQuery({ data: undefined, loading: true });

    render(
      withSession(
        <AuthProvider>
          <div>Editor</div>
        </AuthProvider>
      )
    );

    expect(screen.queryByText('Editor')).not.toBeInTheDocument();
  });

  it('should keep the editor mounted while the session is re-checked on refocus', () => {
    const { rerender } = render(
      withSession(
        <AuthProvider>
          <div>Editor</div>
        </AuthProvider>
      )
    );

    expect(screen.getByText('Editor')).toBeInTheDocument();

    // the page is re-focused: the session is re-checked while the previous
    // session data is still there
    meQuery({ loading: true });

    rerender(
      withSession(
        <AuthProvider>
          <div>Editor</div>
        </AuthProvider>
      )
    );

    expect(screen.getByText('Editor')).toBeInTheDocument();
  });

  it('should not re-check the session when the page becomes hidden', () => {
    const { rerender } = render(
      withSession(
        <AuthProvider>
          <div>Editor</div>
        </AuthProvider>
      )
    );

    refetch.mockClear();
    pageVisible = false;

    rerender(
      withSession(
        <AuthProvider>
          <div>Editor</div>
        </AuthProvider>
      )
    );

    expect(refetch).not.toHaveBeenCalled();
  });

  it('signs in with the user and the token of the editor session', () => {
    setCookie(
      EditorAuthTokenStorageKey,
      JSON.stringify({
        __typename: 'SessionWithTokenWithoutUser',
        token: 'editor-token',
        expiresAt: new Date('2030-01-01').toISOString(),
        createdAt: new Date('2026-01-01').toISOString(),
      })
    );

    render(
      withSession(
        <AuthProvider>
          <SessionConsumer />
        </AuthProvider>
      )
    );

    expect(lastSession()).toEqual({
      email: 'karl@wepublish.ch',
      sessionToken: 'editor-token',
      sessionRoles: [],
    });
  });

  it('counts a visitor without an editor session as logged out', () => {
    meQuery({ data: { me: null } });

    render(
      withSession(
        <AuthProvider>
          <SessionConsumer />
        </AuthProvider>,
        false
      )
    );

    expect(lastSession()).toBeNull();
  });

  it('logs out as soon as the editor session is gone', () => {
    const { rerender } = render(
      withSession(
        <AuthProvider>
          <SessionConsumer />
        </AuthProvider>
      )
    );

    expect(lastSession()).toMatchObject({ email: 'karl@wepublish.ch' });

    rerender(
      withSession(
        <AuthProvider>
          <SessionConsumer />
        </AuthProvider>,
        false
      )
    );

    expect(lastSession()).toBeNull();
  });
});
