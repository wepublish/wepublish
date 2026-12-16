import { createFileRoute } from '@tanstack/react-router';
import { ProfilePage, profileRoute } from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../../integration/default-head';
import { withBajourContainer } from '../../integration/with-container';

export const Route = createFileRoute('/profile/')({
  ...profileRoute(),
  component: withBajourContainer(ProfilePage),
  head: defaultHead,
});
