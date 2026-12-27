import { createFileRoute } from '@tanstack/react-router';
import { profileRoute } from '@wepublish/utils/website/tanstack';

// Production (nw-rebased-deploy) titles the profile; master's Next page never did.
export const Route = createFileRoute('/profile/')({
  ...profileRoute(),
  head: () => ({ meta: [{ title: 'Profil | Neue Wege' }] }),
});
