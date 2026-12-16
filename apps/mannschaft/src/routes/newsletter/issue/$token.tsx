import { createFileRoute } from '@tanstack/react-router';
import { newsletterIssueRoute } from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../../../integration/default-head';

/** The web version of a newsletter issue. */
export const Route = createFileRoute('/newsletter/issue/$token')({
  ...newsletterIssueRoute(),
  head: defaultHead,
});
