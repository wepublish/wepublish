import { ApolloClient, InMemoryCache } from '@apollo/client';
import { ApolloLink, execute } from '@apollo/client/link';
import { AuthTokenStorageKey } from '@wepublish/authentication/website';
import { deleteCookie, setCookie } from 'cookies-next';
import { gql } from 'graphql-tag';
import { Observable } from 'rxjs';

import { authLink } from './auth-link';

const client = new ApolloClient({
  cache: new InMemoryCache(),
  link: ApolloLink.empty(),
});

const session = (token: string) =>
  JSON.stringify({
    __typename: 'SessionWithTokenWithoutUser',
    token,
    expiresAt: new Date('2030-01-01').toISOString(),
    createdAt: new Date('2026-01-01').toISOString(),
  });

const authorization = () =>
  new Promise<string | undefined>(resolve => {
    const capture = new ApolloLink(
      operation =>
        new Observable(subscriber => {
          resolve(operation.getContext().headers?.authorization);
          subscriber.complete();
        })
    );

    execute(
      ApolloLink.from([authLink, capture]),
      {
        query: gql`
          query Me {
            me {
              id
            }
          }
        `,
      },
      { client }
    ).subscribe({});
  });

describe('authLink', () => {
  afterEach(() => {
    deleteCookie(AuthTokenStorageKey);
    deleteCookie('auth.editor-token');
    sessionStorage.clear();
  });

  it('sends the session from the cookie', async () => {
    setCookie(AuthTokenStorageKey, session('reader-token'));

    expect(await authorization()).toBe('Bearer reader-token');
  });

  it('falls back to the per-tab copy a framed page keeps', async () => {
    sessionStorage.setItem(AuthTokenStorageKey, session('framed-token'));

    expect(await authorization()).toBe('Bearer framed-token');
  });

  it('sends no session for a visitor', async () => {
    expect(await authorization()).toBe('');
  });

  it('never sends the editor session of the same host', async () => {
    setCookie('auth.editor-token', session('editor-token'));

    expect(await authorization()).toBe('');
  });
});
