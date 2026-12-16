import { useQuery } from '@apollo/client/react';
import { useUser } from '@wepublish/authentication/website';
import { SessionInfoDocument } from '@wepublish/website/api';
import { useEffect } from 'react';

// Refetched on focus: the confirmation link in the mail finishes the steps in another tab.
export const useRestrictedSession = (): boolean => {
  const { hasUser } = useUser();
  const { data, refetch } = useQuery(SessionInfoDocument, {
    skip: !hasUser,
    fetchPolicy: 'cache-and-network',
  });

  useEffect(() => {
    if (!hasUser) {
      return;
    }

    const onFocus = () => {
      refetch();
    };

    window.addEventListener('focus', onFocus);

    return () => window.removeEventListener('focus', onFocus);
  }, [hasUser, refetch]);

  return data?.sessionInfo.restricted ?? false;
};
