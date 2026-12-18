import { createFileRoute } from '@tanstack/react-router';
import { profileRoute } from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../../integration/default-head';

export const Route = createFileRoute('/profile/')({
  ...profileRoute(),
  head: defaultHead,
});
