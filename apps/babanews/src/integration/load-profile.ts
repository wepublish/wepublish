import { createServerFn } from '@tanstack/react-start';
import {
  createAuthenticatedSsrClient,
  extractCache,
  getRequestSessionToken,
  handleJwtLogin,
} from '@wepublish/utils/website/tanstack/server';
import { MeDocument, NavigationListDocument } from '@wepublish/website/api';

// babanews' own profile page: only Me and the navigation, not the shared page's invoices and subscriptions.
export const loadProfile = createServerFn({ method: 'GET' })
  .validator((data: { jwt?: string }) => data)
  .handler(async ({ data }) => {
    const { client, setToken } = createAuthenticatedSsrClient();

    const minted = await handleJwtLogin(client, data.jwt);

    if (minted) {
      setToken(minted.token);
    }

    const sessionToken = minted ?? getRequestSessionToken();

    if (sessionToken) {
      await Promise.all([
        client.query({ query: MeDocument }),
        client.query({ query: NavigationListDocument }),
      ]);
    }

    return { sessionToken, apollo: extractCache(client) };
  });
