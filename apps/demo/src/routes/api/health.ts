import { createFileRoute } from '@tanstack/react-router';
import { healthHandler } from '@wepublish/utils/website/tanstack/server';

// The helm chart probes this path for liveness, readiness and startup.
export const Route = createFileRoute('/api/health')({
  server: { handlers: { GET: healthHandler } },
});
