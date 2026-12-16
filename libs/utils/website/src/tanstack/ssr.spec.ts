import {
  ApolloClient,
  CombinedGraphQLErrors,
  InMemoryCache,
} from '@apollo/client';
import { isRedirect } from '@tanstack/react-router';
import {
  deleteCookie,
  setCookie,
  setResponseHeader,
} from '@tanstack/react-start/server';
import { AuthTokenStorageKey } from '@wepublish/authentication/website';
import { mockSensitiveDataUser } from '@wepublish/mocks/website';
import {
  FullSessionWithTokenWithoutUserFragment,
  MeDocument,
} from '@wepublish/website/api';

import { PAGE_CACHE_REVALIDATE } from './content-cache-control';
import {
  getPublicEnv,
  handleJwtLogin,
  runContentQueries,
  withAcceptedSession,
} from './ssr';

vi.mock('@tanstack/react-start/server', () => ({
  deleteCookie: vi.fn(),
  getCookie: vi.fn(),
  getRequestHeader: vi.fn(() => 'example.ch'),
  setCookie: vi.fn(),
  setResponseHeader: vi.fn(),
}));

describe('getPublicEnv', () => {
  const env = process.env;

  beforeEach(() => {
    process.env = { ...env };
  });

  afterEach(() => {
    process.env = env;
  });

  it('ships the stripe publishable key to the browser', () => {
    process.env.STRIPE_PUBLIC_KEY = 'pk_test_123';

    expect(getPublicEnv().STRIPE_PUBLIC_KEY).toBe('pk_test_123');
  });

  it('never ships the in-cluster api url', () => {
    process.env.API_URL = 'https://api.example.ch';
    process.env.API_URL_INTERNAL = 'http://api.svc.cluster.local';

    expect(JSON.stringify(getPublicEnv())).not.toContain('cluster.local');
  });

  it('ships what the editor reads at runtime to the browser', () => {
    process.env.EDITOR_URL = 'https://editor-example.wepublish.cloud';
    process.env.COLLAB_URL = 'wss://collab.example.ch';
    process.env.WEP_ONE_URL = 'https://one.wepublish.ch';
    process.env.IMG_MIN_SIZE_TO_COMPRESS = '10';

    expect(getPublicEnv()).toMatchObject({
      EDITOR_URL: 'https://editor-example.wepublish.cloud',
      COLLAB_URL: 'wss://collab.example.ch',
      WEP_ONE_URL: 'https://one.wepublish.ch',
      IMG_MIN_SIZE_TO_COMPRESS: '10',
    });
  });
});

describe('withAcceptedSession', () => {
  const session: FullSessionWithTokenWithoutUserFragment = {
    __typename: 'SessionWithTokenWithoutUser',
    token: 'session-token',
    expiresAt: new Date('2030-01-01').toISOString(),
    createdAt: new Date('2026-01-01').toISOString(),
  };

  const clientWithMe = (me: unknown) => {
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: { request: () => null } as never,
    });
    client.writeQuery({ query: MeDocument, data: { me } as never });

    return client;
  };

  beforeEach(() => {
    vi.mocked(deleteCookie).mockClear();
  });

  it('keeps a session the api accepts', () => {
    const client = clientWithMe(mockSensitiveDataUser());

    expect(withAcceptedSession(client, session)).toBe(session);
    expect(deleteCookie).not.toHaveBeenCalled();
  });

  it('drops a session the api no longer accepts, cookie included', () => {
    const client = clientWithMe(null);

    expect(withAcceptedSession(client, session)).toBeNull();
    expect(deleteCookie).toHaveBeenCalledWith(
      AuthTokenStorageKey,
      expect.objectContaining({ path: '/' })
    );
  });

  it('keeps the session when the user was not fetched', () => {
    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: { request: () => null } as never,
    });

    expect(withAcceptedSession(client, session)).toBe(session);
    expect(deleteCookie).not.toHaveBeenCalled();
  });

  it('passes on no session', () => {
    expect(withAcceptedSession(clientWithMe(null), null)).toBeNull();
    expect(deleteCookie).not.toHaveBeenCalled();
  });
});

describe('runContentQueries', () => {
  beforeEach(() => {
    vi.mocked(setResponseHeader).mockClear();
  });

  // The tag loader answers `null` for a tag the api does not know. Next sent
  // `notFound: true` with `revalidate: 1` for it; the window a missing page
  // gets (the editor preview case) must not apply to a real 404.
  it('never stores a page whose loader found nothing', async () => {
    await runContentQueries(async () => null);

    expect(setResponseHeader).toHaveBeenCalledWith(
      'cache-control',
      'private, no-store, max-age=0'
    );
    expect(setResponseHeader).toHaveBeenCalledWith(PAGE_CACHE_REVALIDATE, '1');
  });

  it('gives a page the api returned its window', async () => {
    await runContentQueries(async () => ({ data: { page: { id: 'p1' } } }));

    expect(setResponseHeader).toHaveBeenCalledWith(
      'cache-control',
      'public, max-age=59, s-maxage=59, stale-if-error=86400'
    );
  });
});

describe('handleJwtLogin', () => {
  const answering = (result: object) =>
    ({ mutate: vi.fn().mockResolvedValue(result) }) as unknown as ApolloClient;

  const thrownBy = async (promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      return error;
    }

    return undefined;
  };

  beforeEach(() => {
    vi.mocked(setCookie).mockClear();
  });

  it('does nothing without a token', async () => {
    const client = answering({});

    expect(await handleJwtLogin(client, undefined)).toBeNull();
    expect(client.mutate).not.toHaveBeenCalled();
  });

  it('signs the reader in with a valid token', async () => {
    const session = await handleJwtLogin(
      answering({
        data: {
          createSessionWithJWT: {
            token: 'session-token',
            expiresAt: '2030-01-01T00:00:00.000Z',
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        },
      }),
      'jwt'
    );

    expect(session?.token).toBe('session-token');
    expect(setCookie).toHaveBeenCalledWith(
      AuthTokenStorageKey,
      expect.stringContaining('session-token'),
      expect.objectContaining({ path: '/' })
    );
  });

  // What Next's handleJwtLogin answered: a 302 to the login form, which says why.
  it('sends a reader with an expired or invalid token to the login', async () => {
    const thrown = await thrownBy(
      handleJwtLogin(
        answering({
          error: new CombinedGraphQLErrors({
            errors: [{ message: 'Invalid JWT' }],
          }),
        }),
        'invalid'
      )
    );

    expect(isRedirect(thrown)).toBe(true);
    expect(thrown).toMatchObject({
      options: {
        href: '/login?error=Dieser%20Link%20ist%20nicht%20mehr%20g%C3%BCltig.%20Bitte%20hier%20einen%20neuen%20Link%20anfordern%20oder%20mit%20Benutzernamen%20und%20Passwort%20anmelden.',
        statusCode: 302,
      },
    });
    // Next's redirect carried no-store; the app middleware leaves a redirect's cache-control alone.
    expect((thrown as Response).headers.get('cache-control')).toBe('no-store');
    expect(setCookie).not.toHaveBeenCalled();
  });

  it('sends the reader to the login when the api cannot be reached', async () => {
    const client = {
      mutate: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    } as unknown as ApolloClient;

    expect(isRedirect(await thrownBy(handleJwtLogin(client, 'jwt')))).toBe(
      true
    );
  });

  it('leaves a TOTP-protected account to the client-side prompt', async () => {
    const session = await handleJwtLogin(
      answering({
        error: new CombinedGraphQLErrors({
          errors: [{ message: 'TOTP_REQUIRED' }],
        }),
      }),
      'jwt'
    );

    expect(session).toBeNull();
  });
});
