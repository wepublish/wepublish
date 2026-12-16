import { ApolloClient, InMemoryCache, HttpLink } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, renderHook } from '@testing-library/react';
import { deleteCookie, setCookie } from 'cookies-next';
import { PropsWithChildren } from 'react';

import {
  AuthTokenStorageKey,
  deleteSessionCookie,
  readSession,
  readSessionToken,
  SessionTokenContext,
  useUser,
  writeSessionCookie,
} from './session.context';

describe('useUser', () => {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new HttpLink({}),
  });
  const setToken = vi.fn().mockResolvedValue(undefined);

  const wrapper = ({ children }: PropsWithChildren) => (
    <ApolloProvider client={client}>
      <SessionTokenContext.Provider value={[null, true, setToken]}>
        {children}
      </SessionTokenContext.Provider>
    </ApolloProvider>
  );

  afterEach(() => {
    vi.restoreAllMocks();
    setToken.mockClear();
  });

  it('clears the session and resets the apollo store on logout', async () => {
    const resetStore = vi
      .spyOn(client, 'resetStore')
      .mockResolvedValue([] as never);

    const { result } = renderHook(() => useUser(), { wrapper });

    await act(() => result.current.logout());

    expect(setToken).toHaveBeenCalledWith(null);
    expect(resetStore).toHaveBeenCalled();
    expect(setToken.mock.invocationCallOrder[0]).toBeLessThan(
      resetStore.mock.invocationCallOrder[0]
    );
  });

  it('resolves when leaving the page aborts the refetch of the reset store', async () => {
    vi.spyOn(client, 'resetStore').mockRejectedValue(
      new DOMException('The operation was aborted.', 'AbortError')
    );

    const { result } = renderHook(() => useUser(), { wrapper });

    await expect(result.current.logout()).resolves.toBeUndefined();
  });
});

describe('readSession', () => {
  const session = {
    __typename: 'SessionWithTokenWithoutUser' as const,
    token: 'session-token',
    expiresAt: new Date('2030-01-01').toISOString(),
    createdAt: new Date('2026-01-01').toISOString(),
  };

  afterEach(() => {
    sessionStorage.clear();
    deleteCookie(AuthTokenStorageKey);
    deleteCookie('auth.other-token');
  });

  it('reads the session from the cookie', () => {
    setCookie(AuthTokenStorageKey, JSON.stringify(session));

    expect(readSession()).toEqual(session);
    expect(readSessionToken()).toBe('session-token');
  });

  it('falls back to the per-tab copy a framed page keeps', () => {
    sessionStorage.setItem(AuthTokenStorageKey, JSON.stringify(session));

    expect(readSession()).toEqual(session);
  });

  it('prefers the cookie over the per-tab copy', () => {
    setCookie(AuthTokenStorageKey, JSON.stringify(session));
    sessionStorage.setItem(
      AuthTokenStorageKey,
      JSON.stringify({ ...session, token: 'stale-token' })
    );

    expect(readSessionToken()).toBe('session-token');
  });

  it('has no session when nothing is stored', () => {
    expect(readSession()).toBeNull();
    expect(readSessionToken()).toBeNull();
  });

  it('reads only the storage key it is given', () => {
    setCookie(AuthTokenStorageKey, JSON.stringify(session));

    expect(readSessionToken('auth.other-token')).toBeNull();

    setCookie(
      'auth.other-token',
      JSON.stringify({ ...session, token: 'other-token' })
    );

    expect(readSessionToken('auth.other-token')).toBe('other-token');
  });
});

describe('writeSessionCookie', () => {
  const session = {
    __typename: 'SessionWithTokenWithoutUser' as const,
    token: 'session-token',
    expiresAt: new Date('2030-01-01').toISOString(),
    createdAt: new Date('2026-01-01').toISOString(),
  };

  it('stores the session under its key until deleted', () => {
    writeSessionCookie(session, 'auth.other-token', '/');

    expect(readSession('auth.other-token')).toEqual(session);

    deleteSessionCookie('auth.other-token', '/');

    expect(readSession('auth.other-token')).toBeNull();
  });

  it('defaults to the website key on every path', () => {
    writeSessionCookie(session);

    expect(readSessionToken()).toBe('session-token');

    deleteSessionCookie();

    expect(readSessionToken()).toBeNull();
  });
});
