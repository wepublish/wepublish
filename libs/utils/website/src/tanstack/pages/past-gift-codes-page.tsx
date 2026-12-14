import { createServerFn } from '@tanstack/react-start';
import {
  MeDocument,
  MyGiftCodesDocument,
  NavigationListDocument,
} from '@wepublish/website/api';

import { PastGiftCodes } from '../../lib/components/profile/past-gift-codes';
import { withAuthGuard } from '../auth-guard';
import {
  createAuthenticatedSsrClient,
  extractCache,
  getRequestSessionToken,
  handleJwtLogin,
  withAcceptedSession,
} from '../ssr';

export const loadPastGiftCodes = createServerFn({ method: 'GET' })
  .validator((data: { jwt?: string }) => data)
  .handler(async ({ data }) => {
    const { client, setToken } = createAuthenticatedSsrClient();

    const minted = await handleJwtLogin(
      client,
      data.jwt,
      !!process.env.HTTP_ONLY_COOKIE
    );

    if (minted) {
      setToken(minted.token);
    }

    const sessionToken = minted ?? getRequestSessionToken();

    if (sessionToken) {
      await Promise.all([
        client.query({ query: MeDocument }),
        client.query({ query: MyGiftCodesDocument }),
        client.query({ query: NavigationListDocument }),
      ]);
    }

    return {
      sessionToken: withAcceptedSession(client, sessionToken),
      apollo: extractCache(client),
    };
  });

export const PastGiftCodesPage = withAuthGuard(PastGiftCodes);
