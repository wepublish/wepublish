import { createFileRoute } from '@tanstack/react-router';
import { notFoundSplatRoute } from '@wepublish/utils/website/tanstack';

import { notFoundHead } from '../integration/default-head';

export const Route = createFileRoute('/$')({
  ...notFoundSplatRoute(),
  head: notFoundHead,
});
