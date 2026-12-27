import { ApolloClient } from '@apollo/client';
import { useNavigate } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { MeDocument, SessionInfoDocument } from '@wepublish/website/api';

import { Welcome } from '../../lib/components/welcome/welcome';
import { withAuthGuard } from '../auth-guard';
import { useQueryParams } from '../router-hooks';
import {
  createAuthenticatedSsrClient,
  extractCache,
  getRequestSessionToken,
} from '../ssr';

export type WelcomePageOptions = {
  profilePath?: string;
};

// Without the session info the first render shows the steps of an unrestricted session.
export const prefetchWelcome = (client: ApolloClient) =>
  Promise.all([
    client.query({ query: MeDocument }),
    client.query({ query: SessionInfoDocument }),
  ]);

export const loadWelcome = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { client } = createAuthenticatedSsrClient();
    const sessionToken = getRequestSessionToken();

    if (sessionToken) {
      await prefetchWelcome(client);
    }

    return { sessionToken, apollo: extractCache(client) };
  }
);

export const createWelcomePage = ({
  profilePath = '/profile',
}: WelcomePageOptions = {}) =>
  withAuthGuard(function WelcomePage({ className }: { className?: string }) {
    const navigate = useNavigate();
    const query = useQueryParams();

    return (
      <Welcome
        className={className}
        emailConfirmed={!!query.emailConfirmed}
        onDone={() => navigate({ href: profilePath, replace: true })}
      />
    );
  });
