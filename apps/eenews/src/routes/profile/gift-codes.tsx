import { createFileRoute } from '@tanstack/react-router';
import { pastGiftCodesRoute } from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../../integration/default-head';
import { withEenewsPageShell } from '../../integration/with-page-shell';

/** `pages/profile/gift-codes.tsx` */
const route = pastGiftCodesRoute();

export const Route = createFileRoute('/profile/gift-codes')({
  ...route,
  component: withEenewsPageShell(route.component),
  head: defaultHead,
});
