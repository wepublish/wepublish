import { isRedirect } from '@tanstack/react-router';

import { Route } from '../routes/profile/subscription/index';

describe('/profile/subscription', () => {
  it('redirects permanently to /profile', () => {
    let thrown: unknown;
    try {
      (Route.options.beforeLoad as () => void)();
    } catch (error) {
      thrown = error;
    }

    expect(isRedirect(thrown)).toBe(true);
    expect(thrown).toMatchObject({
      options: { to: '/profile', statusCode: 308 },
    });
  });
});
