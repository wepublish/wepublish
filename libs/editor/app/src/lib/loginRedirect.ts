import { AuthContext } from '@wepublish/ui/editor';
import { useContext, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export const loginRedirectUrl = ({
  pathname,
  search,
}: Pick<Location, 'pathname' | 'search'>) =>
  `/login?next=${encodeURIComponent(pathname + search)}`;

export function useLoginRedirect() {
  const { session } = useContext(AuthContext);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (session === null && !location.pathname.startsWith('/login')) {
      navigate(loginRedirectUrl(location), { replace: true });
    }
  }, [session, location, navigate]);
}
