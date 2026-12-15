import { LocalStorageKey } from '@wepublish/editor/api';
import { useHref } from 'react-router-dom';

export const IMPERSONATOR_SESSION_KEY = 'wepublish/impersonator-session';

const reload = (url: string) => window.location.assign(url);

export function useReloadTo(assign: (url: string) => void = reload) {
  const root = useHref('/');

  return (to: string) => assign(`${root.replace(/\/$/, '')}${to}`);
}

export function startEditorImpersonation(
  token: string,
  navigate: (to: string) => void
) {
  const supporter = localStorage.getItem(LocalStorageKey.SessionToken);

  if (supporter && !localStorage.getItem(IMPERSONATOR_SESSION_KEY)) {
    localStorage.setItem(IMPERSONATOR_SESSION_KEY, supporter);
  }

  localStorage.setItem(LocalStorageKey.SessionToken, token);
  navigate('/');
}

export function endEditorImpersonation(navigate: (to: string) => void) {
  const supporter = localStorage.getItem(IMPERSONATOR_SESSION_KEY);

  localStorage.removeItem(IMPERSONATOR_SESSION_KEY);

  if (supporter) {
    localStorage.setItem(LocalStorageKey.SessionToken, supporter);
    navigate('/users');
    return;
  }

  localStorage.removeItem(LocalStorageKey.SessionToken);
  navigate('/login');
}
