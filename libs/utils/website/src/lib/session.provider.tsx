import { useLazyQuery } from '@apollo/client/react';
import {
  FullSensitiveDataUserFragment,
  FullSessionWithTokenWithoutUserFragment,
  MeDocument,
} from '@wepublish/website/api';
import {
  AuthTokenStorageKey,
  deleteSessionCookie,
  isFramed,
  SessionTokenContext,
  writeSessionCookie,
} from '@wepublish/authentication/website/session';
import { getCookie } from 'cookies-next';
import {
  memo,
  PropsWithChildren,
  useCallback,
  useEffect,
  useState,
} from 'react';

export const SessionProvider = memo<
  PropsWithChildren<{
    sessionToken: FullSessionWithTokenWithoutUserFragment | null;
    storageKey?: string;
    cookiePath?: string;
  }>
>(function SessionProvider({
  sessionToken,
  storageKey = AuthTokenStorageKey,
  cookiePath = '/',
  children,
}) {
  const [token, setToken] = useState<typeof sessionToken>(sessionToken);
  const [user, setUser] = useState<FullSensitiveDataUserFragment | null>(null);

  const [getMe] = useLazyQuery(MeDocument, {
    fetchPolicy: 'network-only',
  });

  const clearSession = useCallback(() => {
    setToken(null);
    setUser(null);
    sessionStorage.removeItem(storageKey);
    deleteSessionCookie(storageKey, cookiePath);
  }, [storageKey, cookiePath]);

  const fetchMe = useCallback(async () => {
    try {
      const { data } = await getMe();

      if (data && !data.me) {
        clearSession();
        return;
      }

      setUser((data?.me as FullSensitiveDataUserFragment) ?? null);
    } catch {
      setUser(null);
    }
  }, [getMe, clearSession]);

  const setCookieAndToken = useCallback(
    async (newToken: FullSessionWithTokenWithoutUserFragment | null) => {
      setToken(newToken);

      if (newToken) {
        // Browsers drop this SameSite=strict cookie inside a cross-site frame
        // (the editor's preview), so a framed page keeps a per-tab copy that
        // authLink falls back to. Top-level pages stay cookie-only, so a logout
        // in one tab still ends the session in all of them.
        if (isFramed()) {
          sessionStorage.setItem(storageKey, JSON.stringify(newToken));
        }

        await writeSessionCookie(newToken, storageKey, cookiePath);
        fetchMe();
      } else {
        clearSession();
      }
    },
    [fetchMe, clearSession, storageKey, cookiePath]
  );

  useEffect(() => {
    const stored =
      getCookie(storageKey)?.toString() ??
      (isFramed() ? sessionStorage.getItem(storageKey) : null);
    const sToken =
      sessionToken ? sessionToken
      : stored ? (JSON.parse(stored) as FullSessionWithTokenWithoutUserFragment)
      : null;

    if (sToken) {
      setCookieAndToken(sToken);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <SessionTokenContext.Provider
      value={[user, !!token, setCookieAndToken, fetchMe]}
    >
      {children}
    </SessionTokenContext.Provider>
  );
});
