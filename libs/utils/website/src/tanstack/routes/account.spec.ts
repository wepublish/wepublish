import { isRedirect } from '@tanstack/react-router';

import {
  confirmEmailRoute,
  loginSearchSchema,
  profileRoute,
  welcomeRoute,
} from './account';

describe('confirmEmailRoute', () => {
  const route = confirmEmailRoute({ loginPath: '/anmelden' });

  it('reads the token from the confirmation link', () => {
    expect(route.validateSearch.parse({ token: 'confirm-token' })).toEqual({
      token: 'confirm-token',
    });
  });

  it('sends a visit without a token to the login page', () => {
    let thrown: unknown;

    try {
      route.beforeLoad({ search: {} });
    } catch (error) {
      thrown = error;
    }

    expect(isRedirect(thrown)).toBe(true);
    expect((thrown as { options: { href: string } }).options.href).toBe(
      '/anmelden'
    );
  });

  // createConfirmEmailPage (Next) answers 302, TanStack's default is 307.
  it('redirects a visit without a token with a 302', () => {
    let thrown: unknown;

    try {
      route.beforeLoad({ search: {} });
    } catch (error) {
      thrown = error;
    }

    expect(
      (thrown as { options: { statusCode?: number } }).options.statusCode
    ).toBe(302);
  });

  // The router reads `?token=123456` as a number before the schema sees it.
  it('takes a token that is all digits', () => {
    expect(route.validateSearch.parse({ token: 123456 })).toEqual({
      token: 123456,
    });
    expect(() => route.beforeLoad({ search: { token: 123456 } })).not.toThrow();
  });

  it('lets a visit with a token through', () => {
    expect(() =>
      route.beforeLoad({ search: { token: 'confirm-token' } })
    ).not.toThrow();
  });

  // The page drops the token from the address once it has it, as Next's shallow replace did.
  it('keeps the page when it drops the token from the address itself', () => {
    expect(() => route.beforeLoad({ search: {}, cause: 'stay' })).not.toThrow();
  });
});

describe('profileRoute', () => {
  // The confirm-email page sends the reader here once the new address is in
  // place; a search key the schema does not name is dropped.
  it('keeps the note that the new email address is confirmed', () => {
    expect(
      profileRoute().validateSearch.parse({ emailConfirmed: '1' })
    ).toMatchObject({ emailConfirmed: '1' });
  });

  // `/profile?emailConfirmed=1` is where the confirm-email page sends the
  // reader, and the router hands the `1` over as a number.
  it('takes the note as the router reads it from the address', () => {
    expect(profileRoute().validateSearch.parse({ emailConfirmed: 1 })).toEqual({
      emailConfirmed: 1,
    });
  });
});

describe('welcomeRoute', () => {
  it('takes the note that the email address is confirmed as the router reads it', () => {
    expect(
      welcomeRoute().validateSearch.parse({ emailConfirmed: 1, src: 'purl' })
    ).toEqual({ emailConfirmed: 1, src: 'purl' });
  });
});

describe('loginSearchSchema', () => {
  // The personal login link sends a reader who has to pass a second step to
  // the login page with the code; a key the schema does not name is dropped.
  it('keeps the login code and the step it still needs', () => {
    expect(
      loginSearchSchema.parse({
        loginCode: 'ABCDE-12345',
        totpRequired: '1',
        challenge: '1',
      })
    ).toEqual({
      loginCode: 'ABCDE-12345',
      totpRequired: '1',
      challenge: '1',
    });
  });

  // The router reads `totpRequired=1` as the number 1, and a code of digits
  // only as a number too. Refused, the page answers 500; turned into a
  // boolean or a string, the router rewrites the address (`=true`, `="1"`)
  // and answers the reader's first request with a 307 — and the login form
  // looks for exactly `totpRequired=1`.
  it('leaves the address of a code that needs another step as it is', () => {
    const search = { loginCode: 12345678, totpRequired: 1, challenge: 1 };

    expect(loginSearchSchema.parse(search)).toEqual(search);
  });

  // A default would make the router rewrite the address and answer 307.
  it('adds nothing to a plain visit', () => {
    expect(loginSearchSchema.parse({})).toEqual({});
  });
});

// Mails sent before the confirmation moved to /confirm-email link to the
// profile with `?jwt=…&confirmEmailChange=…`; the token confirms the address
// and no longer logs anyone in.
describe('profileRoute and confirmation links of the old kind', () => {
  const route = profileRoute();

  it('passes them on to /confirm-email', () => {
    let thrown: unknown;

    try {
      route.beforeLoad({
        search: { jwt: 'confirm token', confirmEmailChange: 'new@example.com' },
      });
    } catch (error) {
      thrown = error;
    }

    expect(isRedirect(thrown)).toBe(true);
    expect((thrown as { options: { href: string } }).options.href).toBe(
      '/confirm-email?token=confirm%20token'
    );
  });

  it('leaves a login link alone', () => {
    expect(() =>
      route.beforeLoad({ search: { jwt: 'login-jwt' } })
    ).not.toThrow();
  });

  it('keeps both parameters of such a link', () => {
    expect(
      route.validateSearch.parse({
        jwt: 'confirm-token',
        confirmEmailChange: 'new@example.com',
      })
    ).toMatchObject({
      jwt: 'confirm-token',
      confirmEmailChange: 'new@example.com',
    });
  });
});
