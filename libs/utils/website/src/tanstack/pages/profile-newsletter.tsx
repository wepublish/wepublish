import { ProfileNewsletter } from '../../lib/components/profile/profile-newsletter';
import { useQueryParams, useReplaceSearch } from '../router-hooks';

/**
 * `ProfileNewsletter` on TanStack Router: the double opt-in mail links to
 * `/profile?jwt=…&confirmNewsletter=…`, and both go once the token was used.
 * `profileRoute` has to accept `confirmNewsletter`, or the search schema
 * drops it before this reads it.
 */
export function RoutedProfileNewsletter({ className }: { className?: string }) {
  const { confirmNewsletter } = useQueryParams();
  const replaceSearch = useReplaceSearch();

  return (
    <ProfileNewsletter
      className={className}
      confirmToken={
        typeof confirmNewsletter === 'string' ? confirmNewsletter : undefined
      }
      onConfirmTokenUsed={() =>
        replaceSearch(({ confirmNewsletter: _, jwt: __, ...rest }) => rest, {
          resetScroll: false,
        })
      }
    />
  );
}
