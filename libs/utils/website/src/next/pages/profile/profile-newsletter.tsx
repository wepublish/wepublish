import { useRouter } from 'next/router';

import { ProfileNewsletter } from '../../../lib/components/profile/profile-newsletter';

/**
 * `ProfileNewsletter` on the pages router: the double opt-in mail links to
 * `/profile?jwt=…&confirmNewsletter=…`, and both go once the token was used.
 */
export function RoutedProfileNewsletter({ className }: { className?: string }) {
  const router = useRouter();
  const { confirmNewsletter } = router.query;

  return (
    <ProfileNewsletter
      className={className}
      confirmToken={
        typeof confirmNewsletter === 'string' ? confirmNewsletter : undefined
      }
      onConfirmTokenUsed={() => {
        const { confirmNewsletter: _, jwt: __, ...query } = router.query;

        router.replace({ pathname: router.pathname, query }, undefined, {
          shallow: true,
        });
      }}
    />
  );
}
