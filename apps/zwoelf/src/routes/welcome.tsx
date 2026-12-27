import { createFileRoute } from '@tanstack/react-router';
import { welcomeRoute } from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../integration/default-head';

export const Route = createFileRoute('/welcome')({
  ...welcomeRoute(),
  head: defaultHead,
});
