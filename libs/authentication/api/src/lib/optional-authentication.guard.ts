import {
  ExecutionContext,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { GqlExecutionContext } from '@nestjs/graphql';
import { BLOCKED_API_TOKEN, EXPIRED_API_TOKEN } from './auth-session';
import { INVALID_PEER_TOKEN } from './session.strategy';

const CHECKS_OWN_TOKEN_METADATA_KEY = 'checksOwnToken';

export const ChecksOwnToken = () =>
  SetMetadata(CHECKS_OWN_TOKEN_METADATA_KEY, true);

/**
 * This Guard is to attach the user to the request
 */
export class OptionalAuthenticationGuard extends AuthGuard([
  'session',
  'api-token',
]) {
  public override getRequest(context: ExecutionContext) {
    const ctx = GqlExecutionContext.create(context);
    return ctx.getContext().req;
  }

  public override async canActivate(
    context: ExecutionContext
  ): Promise<boolean> {
    if (
      Reflect.getMetadata(CHECKS_OWN_TOKEN_METADATA_KEY, context.getHandler())
    ) {
      return true;
    }

    try {
      await super.canActivate(context);
    } catch (e) {
      if (e instanceof UnauthorizedException) {
        if (e.cause === INVALID_PEER_TOKEN) {
          // To fake needing a token for peering,
          // we want to rethrow to stop the request from happening
          throw e;
        }

        // A key that is refused must stop the request: running it
        // anonymously would hide why from the integrator.
        if (e.cause === EXPIRED_API_TOKEN || e.cause === BLOCKED_API_TOKEN) {
          throw e;
        }

        return true;
      }

      throw e;
    }

    return true;
  }
}
