import { createFileRoute } from '@tanstack/react-router';
import {
  DeactivatedSubscriptionsPage,
  deactivatedSubscriptionsRoute,
} from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../../../integration/default-head';
import { withBajourContainer } from '../../../integration/with-container';

export const Route = createFileRoute('/profile/subscription/deactivated')({
  ...deactivatedSubscriptionsRoute(),
  component: withBajourContainer(DeactivatedSubscriptionsPage),
  head: defaultHead,
});
