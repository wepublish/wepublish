import { renderHook } from '@testing-library/react';
import { AuthContext, AuthContextState } from '@wepublish/ui/editor';
import { createElement, ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';

import { loginRedirectUrl, useLoginRedirect } from './loginRedirect';

describe('loginRedirectUrl', () => {
  it('sends a logged-out visitor back to the page they asked for', () => {
    expect(loginRedirectUrl({ pathname: '/articles', search: '' })).toBe(
      '/login?next=%2Farticles'
    );
  });

  it('keeps the query string, so a copied preview link still opens the preview after login', () => {
    const url = loginRedirectUrl({
      pathname: '/articles/edit/a1',
      search: '?preview=mobile',
    });

    expect(
      new URL(url, 'https://editor.example.com').searchParams.get('next')
    ).toBe('/articles/edit/a1?preview=mobile');
  });
});

describe('useLoginRedirect', () => {
  const renderAt = (
    url: string,
    session: AuthContextState['session'],
    basename?: string
  ) =>
    renderHook(
      () => {
        useLoginRedirect();

        return useLocation();
      },
      {
        wrapper: ({ children }: { children: ReactNode }) =>
          createElement(
            MemoryRouter,
            { basename, initialEntries: [url] },
            createElement(
              AuthContext.Provider,
              { value: { session } },
              children
            )
          ),
      }
    ).result;

  it('sends a logged-out visitor to the editor login under the base path', () => {
    const location = renderAt(
      '/editor/articles?preview=mobile',
      null,
      '/editor'
    );

    expect(location.current.pathname).toBe('/login');
    expect(new URLSearchParams(location.current.search).get('next')).toBe(
      '/articles?preview=mobile'
    );
  });

  it('sends a logged-out visitor to the login at the root', () => {
    const location = renderAt('/articles', null);

    expect(location.current.pathname + location.current.search).toBe(
      '/login?next=%2Farticles'
    );
  });

  it('leaves the login pages alone', () => {
    const location = renderAt('/login/reset-password', null);

    expect(location.current.pathname).toBe('/login/reset-password');
    expect(location.current.search).toBe('');
  });

  it('waits while the session is still being checked', () => {
    const location = renderAt('/articles', undefined);

    expect(location.current.pathname).toBe('/articles');
  });
});
