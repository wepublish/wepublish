import { createFileRoute } from '@tanstack/react-router';

import { renewalMailRedirect } from '../../integration/legacy-redirects';

export const Route = createFileRoute('/p/$')({
  beforeLoad: renewalMailRedirect,
});
