import { useApolloClient } from '@apollo/client/react';
import {
  FullSensitiveDataUserFragment,
  FullSessionWithTokenWithoutUserFragment,
} from '@wepublish/website/api';
import { deleteCookie, getCookie, setCookie } from 'cookies-next';
import { createContext, useContext } from 'react';

export const AuthTokenStorageKey = 'auth.token';

export const isFramed = () => window.parent !== window;

export const readSession = (
  storageKey = AuthTokenStorageKey
): FullSessionWithTokenWithoutUserFragment | null => {
  const stored =
    getCookie(storageKey)?.toString() ?? sessionStorage.getItem(storageKey);

  return stored ? JSON.parse(stored) : null;
};

export const toSession = ({
  token,
  expiresAt,
  createdAt,
}: Pick<
  FullSessionWithTokenWithoutUserFragment,
  'token' | 'expiresAt' | 'createdAt'
>): FullSessionWithTokenWithoutUserFragment => ({
  __typename: 'SessionWithTokenWithoutUser',
  token,
  expiresAt,
  createdAt,
});

export const readSessionToken = (storageKey = AuthTokenStorageKey) =>
  readSession(storageKey)?.token ?? null;

export const writeSessionCookie = (
  session: FullSessionWithTokenWithoutUserFragment,
  storageKey = AuthTokenStorageKey,
  path = '/'
) =>
  setCookie(storageKey, JSON.stringify(session), {
    expires: new Date(session.expiresAt),
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path,
  });

export const deleteSessionCookie = (
  storageKey = AuthTokenStorageKey,
  path = '/'
) => deleteCookie(storageKey, { path });

export const SessionTokenContext = createContext<
  | [
      FullSensitiveDataUserFragment | null | undefined,
      boolean,
      (value: FullSessionWithTokenWithoutUserFragment | null) => Promise<void>,
      /**
       * Fetches the user again. For pages that change the user on the API
       * and go on to a page that reads them from this context.
       */
      (() => Promise<void>)?,
    ]
  | null
>(null);

const useSessionContext = () => {
  const context = useContext(SessionTokenContext);

  if (!context) {
    throw new Error('SessionTokenContext has not been provided.');
  }

  return context;
};

const noRefresh = async () => undefined;

export const useUser = () => {
  const client = useApolloClient();
  const [user, hasUser, setToken, refreshUser = noRefresh] =
    useSessionContext();

  const logout = async () => {
    await setToken(null);
    // Refreshes the page's data for the logged-out visitor. A query still
    // running for the user who just left is cancelled or refused, which does
    // not undo the logout.
    await client.resetStore().catch(() => undefined);
  };

  return { user, hasUser, setToken, refreshUser, logout };
};
