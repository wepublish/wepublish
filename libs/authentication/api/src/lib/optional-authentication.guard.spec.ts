import { UnauthorizedException } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';

import { BLOCKED_API_TOKEN, EXPIRED_API_TOKEN } from './auth-session';
import {
  ChecksOwnToken,
  OptionalAuthenticationGuard,
} from './optional-authentication.guard';

vi.mock('@nestjs/graphql', async () => ({
  ...(await vi.importActual('@nestjs/graphql')),
  GqlExecutionContext: { create: vi.fn() },
}));

const authenticateWith = (error: unknown) =>
  vi
    .spyOn(
      Object.getPrototypeOf(OptionalAuthenticationGuard.prototype),
      'canActivate'
    )
    .mockRejectedValue(error);

const contextOf = (handler: () => void = () => undefined) =>
  ({ getHandler: () => handler }) as any;

describe('OptionalAuthenticationGuard', () => {
  beforeEach(() => {
    vi.mocked(GqlExecutionContext.create).mockReturnValue({
      getContext: () => ({ req: {} }),
    } as any);
  });

  afterEach(() => vi.restoreAllMocks());

  it('lets an unknown token through as an anonymous request', async () => {
    authenticateWith(new UnauthorizedException());

    expect(
      await new OptionalAuthenticationGuard().canActivate(contextOf())
    ).toBe(true);
  });

  it('stops a request made with an expired api key instead of running it anonymously', async () => {
    const expired = new UnauthorizedException('expired', {
      cause: EXPIRED_API_TOKEN,
    });
    authenticateWith(expired);

    await expect(
      new OptionalAuthenticationGuard().canActivate(contextOf())
    ).rejects.toBe(expired);
  });

  it('stops a request made with an api key its creator no longer answers for', async () => {
    const blocked = new UnauthorizedException('blocked', {
      cause: BLOCKED_API_TOKEN,
    });
    authenticateWith(blocked);

    await expect(
      new OptionalAuthenticationGuard().canActivate(contextOf())
    ).rejects.toBe(blocked);
  });

  it('looks no session up for a handler that checks its own token', async () => {
    const lookup = authenticateWith(new Error('connection refused'));
    const handler = () => undefined;
    ChecksOwnToken()(handler);

    expect(
      await new OptionalAuthenticationGuard().canActivate(contextOf(handler))
    ).toBe(true);
    expect(lookup).not.toHaveBeenCalled();

    await expect(
      new OptionalAuthenticationGuard().canActivate(contextOf())
    ).rejects.toThrow('connection refused');
  });
});
