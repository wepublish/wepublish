import { createFileRoute } from '@tanstack/react-router';
import { redirectRoute } from '@wepublish/utils/website/tanstack';

export const Route = createFileRoute('/profile/subscription/')(
  redirectRoute('/profile', { permanent: true })
);
