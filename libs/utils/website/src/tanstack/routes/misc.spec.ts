import { isRedirect } from '@tanstack/react-router';

import { redirectRoute } from './misc';

const thrownBy = (route: ReturnType<typeof redirectRoute>) => {
  try {
    route.beforeLoad();
  } catch (error) {
    return error;
  }

  return undefined;
};

describe('redirectRoute', () => {
  it('answers like a temporary next.config redirect', () => {
    const thrown = thrownBy(redirectRoute('/author'));

    expect(isRedirect(thrown)).toBe(true);
    expect(thrown).toMatchObject({
      options: { to: '/author', statusCode: 307 },
    });
  });

  it('answers like a permanent next.config redirect', () => {
    expect(
      thrownBy(redirectRoute('/profile', { permanent: true }))
    ).toMatchObject({ options: { to: '/profile', statusCode: 308 } });
  });

  // Next passes the query string on to the destination.
  it('keeps the query string', () => {
    expect(thrownBy(redirectRoute('/profile'))).toMatchObject({
      options: { search: true },
    });
  });
});
