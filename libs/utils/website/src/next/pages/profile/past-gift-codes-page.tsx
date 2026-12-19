import { NextPage, NextPageContext } from 'next';
import { ComponentProps } from 'react';
import {
  addClientCacheToProps,
  getApiClient,
  MeDocument,
  MyGiftCodesDocument,
  NavigationListDocument,
} from '@wepublish/website/api';

import { withAuthGuard } from '../../auth-guard';
import { ssrAuthLink } from '../../../lib/auth-link';
import {
  getSessionTokenProps,
  withAcceptedSessionProps,
} from '../../get-session-token-props';
import { handleJwtLogin } from '../../handle-jwt-login';
import { getApiUrl } from '../../../lib/api-url';
import { PastGiftCodes } from '../../../lib/components/profile/past-gift-codes';

const GuardedPastGiftCodes = withAuthGuard(PastGiftCodes) as NextPage<
  ComponentProps<typeof PastGiftCodes>
>;
GuardedPastGiftCodes.getInitialProps = async (ctx: NextPageContext) => {
  if (typeof window !== 'undefined') {
    return {};
  }

  const client = getApiClient(getApiUrl(), [
    ssrAuthLink(
      async () => (await getSessionTokenProps(ctx)).sessionToken?.token
    ),
  ]);

  await handleJwtLogin(ctx, client, !!process.env.HTTP_ONLY_COOKIE);

  const sessionProps = await getSessionTokenProps(ctx);

  if (sessionProps.sessionToken) {
    await Promise.all([
      client.query({ query: MeDocument }),
      client.query({ query: MyGiftCodesDocument }),
      client.query({ query: NavigationListDocument }),
    ]);
  }

  return addClientCacheToProps(
    client,
    withAcceptedSessionProps(ctx, client, sessionProps)
  );
};

export { GuardedPastGiftCodes as PastGiftCodesPage };
