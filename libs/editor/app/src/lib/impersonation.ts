import {
  deleteSessionCookie,
  readSession,
  writeSessionCookie,
} from '@wepublish/authentication/website/session';
import { EditorAuthTokenStorageKey } from '@wepublish/editor/api';
import type { FullSessionWithTokenWithoutUserFragment } from '@wepublish/website/api';
import { getCookie } from 'cookies-next';
import { useHref } from 'react-router-dom';

export const IMPERSONATOR_SESSION_KEY = 'auth.editor-impersonator';

type SetToken = (
  session: FullSessionWithTokenWithoutUserFragment | null
) => Promise<void>;

const reload = (url: string) => window.location.assign(url);

export function useReloadTo(assign: (url: string) => void = reload) {
  const root = useHref('/');

  return (to: string) => assign(`${root.replace(/\/$/, '')}${to}`);
}

// The editor's cookies stay below its base path, out of reach of the website's pages.
export const useCookiePath = () => useHref('/');

const takeSupporterSession = (
  cookiePath: string
): FullSessionWithTokenWithoutUserFragment | null => {
  try {
    return readSession(IMPERSONATOR_SESSION_KEY);
  } catch {
    return null;
  } finally {
    deleteSessionCookie(IMPERSONATOR_SESSION_KEY, cookiePath);
  }
};

export async function startEditorImpersonation(
  session: FullSessionWithTokenWithoutUserFragment,
  setToken: SetToken,
  navigate: (to: string) => void,
  cookiePath: string
) {
  const supporter = readSession(EditorAuthTokenStorageKey);

  if (supporter && !getCookie(IMPERSONATOR_SESSION_KEY)) {
    writeSessionCookie(supporter, IMPERSONATOR_SESSION_KEY, cookiePath);
  }

  await setToken(session);
  navigate('/');
}

export async function endEditorImpersonation(
  setToken: SetToken,
  navigate: (to: string) => void,
  cookiePath: string
) {
  const supporter = takeSupporterSession(cookiePath);

  if (supporter) {
    await setToken(supporter);
    navigate('/users');
    return;
  }

  await setToken(null);
  navigate('/login');
}
