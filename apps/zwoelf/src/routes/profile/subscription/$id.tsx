import { createFileRoute } from '@tanstack/react-router';
import { subscriptionRoute } from '@wepublish/utils/website/tanstack';

import { defaultOrNotFoundHead } from '../../../integration/default-head';

export const Route = createFileRoute('/profile/subscription/$id')({
  ...subscriptionRoute(),
  head: defaultOrNotFoundHead,
});
