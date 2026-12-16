import { ApolloLink, DefaultContext } from '@apollo/client';
import { readSessionToken } from '@wepublish/authentication/website';
import { from, mergeMap, Observable } from 'rxjs';

export const authLink = new ApolloLink((operation, forward) => {
  const token = readSessionToken();

  operation.setContext((context: DefaultContext) => ({
    ...context,
    headers: {
      ...context.headers,
      authorization: token ? `Bearer ${token}` : '',
    },
    credentials: 'include',
  }));

  return forward(operation);
});

export const ssrAuthLink = (
  token:
    | string
    | undefined
    | (() => string | undefined | Promise<string | undefined>)
): ApolloLink =>
  new ApolloLink((operation, forward) => {
    operation.setContext(async (context: DefaultContext) => {
      const tok = typeof token === 'function' ? await token() : token;

      return {
        ...context,
        headers: {
          ...context.headers,
          authorization: tok ? `Bearer ${tok}` : '',
        },
        credentials: 'include',
      };
    });

    const promise = Promise.resolve().then(async () => {
      const tok = typeof token === 'function' ? await token() : token;

      operation.setContext((context: DefaultContext) => {
        return {
          ...context,
          headers: {
            ...context.headers,
            authorization: tok ? `Bearer ${tok}` : '',
          },
          credentials: 'include',
        };
      });

      return operation;
    });

    return chainOperation(promise, forward);
  });

// Apollo Client 4 links are rxjs based

function chainOperation<T, R>(
  promise: Promise<T>,
  forward: (op: T) => Observable<R>
): Observable<R> {
  return from(promise).pipe(mergeMap(op => forward(op)));
}
