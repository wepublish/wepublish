import { createFileRoute } from '@tanstack/react-router';
import { healthHandler } from '@wepublish/utils/website/tanstack/server';

export const Route = createFileRoute('/api/health')({
  server: { handlers: { GET: healthHandler } },
});
