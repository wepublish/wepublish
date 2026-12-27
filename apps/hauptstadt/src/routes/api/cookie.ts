import { createFileRoute } from '@tanstack/react-router';

import {
  readSessionCookie,
  removeSessionCookie,
  writeSessionCookie,
} from '../../session-cookie';

// AsyncSessionProvider keeps the session here: only the server can write an HttpOnly cookie.
export const Route = createFileRoute('/api/cookie')({
  server: {
    handlers: {
      GET: ({ request }) => readSessionCookie(request),
      POST: ({ request }) => writeSessionCookie(request),
      DELETE: () => removeSessionCookie(),
    },
  },
});
