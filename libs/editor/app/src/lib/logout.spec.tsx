import { render, screen } from '@testing-library/react';
import { AuthDispatchContext } from '@wepublish/ui/editor';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { Logout } from './logout';

const { revoke, setToken } = vi.hoisted(() => ({
  revoke: vi.fn(),
  setToken: vi.fn(async () => undefined),
}));

vi.mock('@apollo/client/react', async importActual => ({
  ...(await importActual<typeof import('@apollo/client/react')>()),
  useMutation: () => [revoke],
}));

vi.mock('@wepublish/editor/api', () => ({ getApiClientV2: vi.fn() }));

vi.mock('@wepublish/authentication/website/session', () => ({
  useUser: () => ({ setToken }),
}));

vi.mock('@wepublish/ui/editor', async () => {
  const { createContext } =
    await vi.importActual<typeof import('react')>('react');

  return {
    AuthDispatchActionType: { Logout: 'logout' },
    AuthDispatchContext: createContext(() => undefined),
  };
});

const logOut = async () => {
  const dispatch = vi.fn();

  render(
    <AuthDispatchContext.Provider value={dispatch}>
      <MemoryRouter initialEntries={['/logout']}>
        <Routes>
          <Route
            path="/logout"
            element={<Logout />}
          />
          <Route
            path="/login"
            element={<p data-testid="login-page" />}
          />
        </Routes>
      </MemoryRouter>
    </AuthDispatchContext.Provider>
  );

  await screen.findByTestId('login-page');

  return dispatch;
};

describe('Logout', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('revokes the session on the API, then forgets it, then shows the login', async () => {
    revoke.mockResolvedValue({});

    const dispatch = await logOut();

    expect(setToken).toHaveBeenCalledWith(null);
    expect(dispatch).toHaveBeenCalledWith({ type: 'logout' });
    expect(revoke.mock.invocationCallOrder[0]).toBeLessThan(
      setToken.mock.invocationCallOrder[0]
    );
    expect(setToken.mock.invocationCallOrder[0]).toBeLessThan(
      dispatch.mock.invocationCallOrder[0]
    );
  });

  it('forgets the session even when the API cannot revoke it', async () => {
    revoke.mockRejectedValue(new Error('offline'));

    const dispatch = await logOut();

    expect(setToken).toHaveBeenCalledWith(null);
    expect(dispatch).toHaveBeenCalledWith({ type: 'logout' });
  });
});
