import { createFileRoute } from '@tanstack/react-router';
import { newsletterUnsubscribeRoute } from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../../../integration/default-head';
import { withEenewsPageShell } from '../../../integration/with-page-shell';

const route = newsletterUnsubscribeRoute();

/** The unsubscribe link of a newsletter mail; `…/test` in test mails. */
export const Route = createFileRoute('/newsletter/unsubscribe/$token')({
  ...route,
  component: withEenewsPageShell(route.component),
  head: defaultHead,
});
