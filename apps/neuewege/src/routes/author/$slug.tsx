import { createFileRoute } from '@tanstack/react-router';
import { authorRoute } from '@wepublish/utils/website/tanstack';

import { defaultOrNotFoundHead } from '../../integration/default-head';

export const Route = createFileRoute('/author/$slug')({
  ...authorRoute(),
  head: defaultOrNotFoundHead,
});
