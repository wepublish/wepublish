import { createFileRoute } from '@tanstack/react-router';
import { notFoundSplatRoute } from '@wepublish/utils/website/tanstack';

import { notFoundHead } from '../../integration/default-head';

// Next answered /404 (and /de/404, /fr/404) with its 404 page and status; `$slug` would serve the CMS page with a 200.
export const Route = createFileRoute('/$locale/404')({
  ...notFoundSplatRoute(),
  head: notFoundHead,
});
