import { renderHook } from '@testing-library/react';
import { EditorAuthTokenStorageKey } from '@wepublish/editor/api';
import { deleteCookie, getCookie, setCookie } from 'cookies-next';
import { createElement, ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';

import {
  endEditorImpersonation,
  IMPERSONATOR_SESSION_KEY,
  startEditorImpersonation,
  useCookiePath,
  useReloadTo,
} from './impersonation';

vi.mock('cookies-next', async importOriginal => {
  const actual = await importOriginal<typeof import('cookies-next')>();

  return {
    ...actual,
    setCookie: vi.fn(actual.setCookie),
    deleteCookie: vi.fn(actual.deleteCookie),
  };
});

const kept = () =>
  JSON.parse(getCookie(IMPERSONATOR_SESSION_KEY)?.toString() ?? 'null');

const session = (token: string) => ({
  __typename: 'SessionWithTokenWithoutUser' as const,
  token,
  expiresAt: new Date('2030-01-01').toISOString(),
  createdAt: new Date('2026-01-01').toISOString(),
});

describe('editor impersonation', () => {
  const setToken = vi.fn(async () => undefined);
  const navigate = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    deleteCookie(EditorAuthTokenStorageKey);
    deleteCookie(IMPERSONATOR_SESSION_KEY);
    setToken.mockClear();
    navigate.mockClear();
  });

  it('keeps the supporter session aside and switches to the user', async () => {
    setCookie(
      EditorAuthTokenStorageKey,
      JSON.stringify(session('supporter-token'))
    );

    await startEditorImpersonation(
      session('user-token'),
      setToken,
      navigate,
      '/'
    );

    expect(kept()).toEqual(session('supporter-token'));
    expect(localStorage.length).toBe(0);
    expect(setToken).toHaveBeenCalledWith(session('user-token'));
    expect(navigate).toHaveBeenCalledWith('/');
    expect(setToken.mock.invocationCallOrder[0]).toBeLessThan(
      navigate.mock.invocationCallOrder[0]
    );
  });

  // Same as the editor session: website pages and their scripts never see it.
  it('keeps the supporter session below the editor, until it expires', async () => {
    setCookie(
      EditorAuthTokenStorageKey,
      JSON.stringify(session('supporter-token'))
    );

    await startEditorImpersonation(
      session('user-token'),
      setToken,
      navigate,
      '/editor'
    );

    expect(setCookie).toHaveBeenCalledWith(
      IMPERSONATOR_SESSION_KEY,
      JSON.stringify(session('supporter-token')),
      expect.objectContaining({
        path: '/editor',
        expires: new Date('2030-01-01'),
      })
    );
  });

  it('keeps the first supporter session when it switches again', async () => {
    setCookie(
      IMPERSONATOR_SESSION_KEY,
      JSON.stringify(session('supporter-token'))
    );
    setCookie(EditorAuthTokenStorageKey, JSON.stringify(session('user-token')));

    await startEditorImpersonation(
      session('other-token'),
      setToken,
      navigate,
      '/'
    );

    expect(kept()).toEqual(session('supporter-token'));
  });

  it('goes back to the supporter session when it ends', async () => {
    setCookie(
      IMPERSONATOR_SESSION_KEY,
      JSON.stringify(session('supporter-token'))
    );

    await endEditorImpersonation(setToken, navigate, '/');

    expect(setToken).toHaveBeenCalledWith(session('supporter-token'));
    expect(kept()).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/users');
  });

  it('removes the kept session from the path it was stored at', async () => {
    await endEditorImpersonation(setToken, navigate, '/editor');

    expect(deleteCookie).toHaveBeenCalledWith(IMPERSONATOR_SESSION_KEY, {
      path: '/editor',
    });
  });

  it('logs out when there is no supporter session to go back to', async () => {
    await endEditorImpersonation(setToken, navigate, '/');

    expect(setToken).toHaveBeenCalledWith(null);
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('logs out when the kept supporter session cannot be read', async () => {
    setCookie(IMPERSONATOR_SESSION_KEY, 'supporter-token');

    await endEditorImpersonation(setToken, navigate, '/');

    expect(setToken).toHaveBeenCalledWith(null);
    expect(kept()).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/login');
  });
});

describe('useCookiePath', () => {
  const cookiePathAt = (basename?: string) =>
    renderHook(() => useCookiePath(), {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(
          MemoryRouter,
          { basename, initialEntries: [`${basename ?? ''}/users`] },
          children
        ),
    }).result.current;

  it('is the base path the editor runs at', () => {
    expect(cookiePathAt('/editor')).toBe('/editor');
    expect(cookiePathAt()).toBe('/');
  });
});

describe('useReloadTo', () => {
  const reloadAt = (basename?: string) => {
    const assign = vi.fn();
    const { result } = renderHook(() => useReloadTo(assign), {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(
          MemoryRouter,
          { basename, initialEntries: [`${basename ?? ''}/users/edit/u1`] },
          children
        ),
    });

    return { reloadTo: result.current, assign };
  };

  it('loads the page under the base path the editor runs at', () => {
    const { reloadTo, assign } = reloadAt('/editor');

    reloadTo('/users');

    expect(assign).toHaveBeenCalledWith('/editor/users');
  });

  it('loads the plain path when the editor runs at the root', () => {
    const { reloadTo, assign } = reloadAt();

    reloadTo('/users');

    expect(assign).toHaveBeenCalledWith('/users');
  });
});
