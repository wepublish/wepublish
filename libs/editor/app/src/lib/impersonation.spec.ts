import { renderHook } from '@testing-library/react';
import { LocalStorageKey } from '@wepublish/editor/api';
import { createElement, ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';

import {
  endEditorImpersonation,
  IMPERSONATOR_SESSION_KEY,
  startEditorImpersonation,
  useReloadTo,
} from './impersonation';

describe('editor impersonation', () => {
  beforeEach(() => localStorage.clear());

  it('keeps the supporter session aside and switches to the user', () => {
    localStorage.setItem(LocalStorageKey.SessionToken, 'supporter-token');
    const navigate = vi.fn();

    startEditorImpersonation('user-token', navigate);

    expect(localStorage.getItem(IMPERSONATOR_SESSION_KEY)).toBe(
      'supporter-token'
    );
    expect(localStorage.getItem(LocalStorageKey.SessionToken)).toBe(
      'user-token'
    );
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('goes back to the supporter session when it ends', () => {
    localStorage.setItem(IMPERSONATOR_SESSION_KEY, 'supporter-token');
    localStorage.setItem(LocalStorageKey.SessionToken, 'user-token');
    const navigate = vi.fn();

    endEditorImpersonation(navigate);

    expect(localStorage.getItem(LocalStorageKey.SessionToken)).toBe(
      'supporter-token'
    );
    expect(localStorage.getItem(IMPERSONATOR_SESSION_KEY)).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/users');
  });

  it('logs out when there is no supporter session to go back to', () => {
    localStorage.setItem(LocalStorageKey.SessionToken, 'user-token');
    const navigate = vi.fn();

    endEditorImpersonation(navigate);

    expect(localStorage.getItem(LocalStorageKey.SessionToken)).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/login');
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
