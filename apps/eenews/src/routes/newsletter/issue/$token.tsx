import { createFileRoute } from '@tanstack/react-router';
import { newsletterIssueRoute } from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../../../integration/default-head';
import { withEenewsPageShell } from '../../../integration/with-page-shell';

const route = newsletterIssueRoute();

/** The web version of a newsletter issue. */
export const Route = createFileRoute('/newsletter/issue/$token')({
  ...route,
  component: withEenewsPageShell(route.component),
  head: defaultHead,
});
