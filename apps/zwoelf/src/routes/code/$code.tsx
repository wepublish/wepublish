import { createFileRoute } from '@tanstack/react-router';
import { loginCodeRoute } from '@wepublish/utils/website/tanstack';

import { defaultHead } from '../../integration/default-head';

export const Route = createFileRoute('/code/$code')({
  ...loginCodeRoute({ next: '/welcome?src=purl' }),
  head: defaultHead,
});
