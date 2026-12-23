import { Injectable } from '@nestjs/common';
import { PrismaClient, SessionOrigin, User } from '@prisma/client';
import { AuthSessionType, AuthSession } from './auth-session';
import { grantsOnlyReaderAccess } from '@wepublish/permissions';
import { addPredefinedPermissions } from '@wepublish/permissions/api';
import { NamespacedCache } from '@wepublish/kv-ttl-cache/api';
import {
  matchesPlaceholderEmail,
  parsePlaceholderEmailPatterns,
  PLACEHOLDER_EMAIL_PATTERNS_SETTING,
} from '@wepublish/utils/api';
import { isSessionRestricted } from './session-restriction';
import {
  SESSION_CACHE_NAMESPACE,
  SESSION_CACHE_TTL_SECONDS,
  SessionCacheInvalidator,
  sessionCacheKey,
} from './session-cache';

const withoutToken = <T extends { token: string }>(
  session: T | null
): Omit<T, 'token'> | null =>
  session &&
  (Object.fromEntries(
    Object.entries(session).filter(([key]) => key !== 'token')
  ) as Omit<T, 'token'>);

@Injectable()
export class AuthenticationService {
  constructor(
    private prisma: PrismaClient,
    private kv: NamespacedCache,
    private sessionCache: SessionCacheInvalidator
  ) {}

  public async getPlaceholderEmailPatterns(): Promise<string[]> {
    return this.kv.getOrLoadNs(
      'placeholder-email',
      'patterns',
      async () => {
        const setting = await this.prisma.setting.findUnique({
          where: { name: PLACEHOLDER_EMAIL_PATTERNS_SETTING },
        });

        return parsePlaceholderEmailPatterns(setting?.value);
      },
      60
    );
  }

  public async isPlaceholderEmail(
    email: string | null | undefined
  ): Promise<boolean> {
    if (!email) {
      return false;
    }

    return matchesPlaceholderEmail(
      email,
      await this.getPlaceholderEmailPatterns()
    );
  }

  public async getUserSession(token: string): Promise<AuthSession | null> {
    const session = await this.kv.getOrLoadNs(
      SESSION_CACHE_NAMESPACE,
      sessionCacheKey('user', token),
      async () => withoutToken(await this.loadUserSession(token)),
      SESSION_CACHE_TTL_SECONDS
    );

    return session && ({ ...session, token } as AuthSession);
  }

  public async getPeerSession(token: string): Promise<AuthSession | null> {
    const session = await this.kv.getOrLoadNs(
      SESSION_CACHE_NAMESPACE,
      sessionCacheKey('peer', token),
      async () => withoutToken(await this.loadPeerSession(token)),
      SESSION_CACHE_TTL_SECONDS
    );

    return session && ({ ...session, token } as AuthSession);
  }

  /** Whether a session of this user may only finish setting up the account. */
  public async sessionRestriction({
    origin,
    emailConfirmedAt,
    user,
  }: {
    origin: SessionOrigin;
    emailConfirmedAt: Date | null | undefined;
    user: Pick<User, 'email' | 'roleIDs'>;
  }) {
    const [placeholderEmail, roles] = await Promise.all([
      this.isPlaceholderEmail(user.email),
      this.prisma.userRole
        .findMany({ where: { id: { in: user.roleIDs } } })
        .then(found => found.map(addPredefinedPermissions)),
    ]);

    return {
      placeholderEmail,
      roles,
      restricted: isSessionRestricted({
        origin,
        placeholderEmail,
        readerOnly: grantsOnlyReaderAccess(
          roles.flatMap(role => role.permissionIDs)
        ),
        emailConfirmedAt,
      }),
    };
  }

  private async loadUserSession(token: string): Promise<AuthSession | null> {
    const session = await this.prisma.session.findFirst({
      where: {
        token,
      },
      include: {
        user: {
          include: { address: true, paymentProviderCustomers: true },
        },
      },
    });

    if (session && session.user) {
      const { placeholderEmail, restricted, roles } =
        await this.sessionRestriction({
          origin: session.origin,
          emailConfirmedAt: session.emailConfirmedAt,
          user: session.user,
        });

      return {
        type: AuthSessionType.User,
        id: session.id,
        token: session.token,
        createdAt: session.createdAt,
        authenticatedAt: session.authenticatedAt,
        expiresAt: session.expiresAt,
        origin: session.origin,
        placeholderEmail,
        restricted,
        impersonatedBy: session.impersonatedBy,
        canImpersonate: session.canImpersonate ?? false,
        user: session.user,
        roles,
      };
    }

    return null;
  }

  private async loadPeerSession(token: string): Promise<AuthSession | null> {
    const tokenMatch = await this.prisma.token.findFirst({
      where: {
        token,
      },
    });

    if (tokenMatch) {
      return {
        type: AuthSessionType.Token,
        id: tokenMatch.id,
        name: tokenMatch.name,
        token: tokenMatch.token,
        roles: (
          await this.prisma.userRole.findMany({
            where: {
              id: {
                in: tokenMatch.roleIDs,
              },
            },
          })
        ).map(addPredefinedPermissions),
      };
    }

    return null;
  }

  public isSessionValid(session: AuthSession | null) {
    if (!session) {
      return false;
    }

    if (session.type === AuthSessionType.User) {
      return session.expiresAt > new Date() && session.user?.active === true;
    }

    return true;
  }

  public async revokeUserSessions(
    userId: string,
    options?: {
      exceptToken?: string;
      exceptSessionId?: string;
      /** Only the sessions that logged in this way. */
      origin?: SessionOrigin;
    }
  ) {
    const { count } = await this.prisma.session.deleteMany({
      where: {
        userID: userId,
        ...(options?.exceptToken ?
          { token: { not: options.exceptToken } }
        : {}),
        ...(options?.exceptSessionId ?
          { id: { not: options.exceptSessionId } }
        : {}),
        ...(options?.origin ? { origin: options.origin } : {}),
      },
    });

    // Sessions are cached by token, so a revoked one would otherwise keep
    // working until its cache entry expires.
    await this.sessionCache.invalidate();

    if (
      !options?.exceptToken &&
      !options?.exceptSessionId &&
      !options?.origin
    ) {
      await this.prisma.mcpOAuthArtifact.deleteMany({
        where: { accountId: userId },
      });
    }

    return count;
  }
}
