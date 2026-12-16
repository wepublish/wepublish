import { Injectable } from '@nestjs/common';
import { PrismaClient, SessionOrigin, User, UserRole } from '@prisma/client';
import {
  AuthenticationService,
  AuthSessionType,
  UserSession,
} from '@wepublish/authentication/api';
import { CanLoginEditor } from '@wepublish/permissions';
import { hasPermission } from '@wepublish/permissions/api';
import { createHmac } from 'node:crypto';
import { sha256 } from '../oauth/oauth-adapter';
import { deriveKey } from '../oauth/derive-key';

export type EligibleUser = {
  user: User;
  roles: UserRole[];
  placeholderEmail: boolean;
};

/**
 * Who may use /mcp, decided from the database on every call (never from the
 * token and never from the session cache): an active user who may sign in to
 * the editor. Role changes and deactivation count at once.
 */
@Injectable()
export class McpAccountService {
  private stampKey = deriveKey('wepublish-mcp-credential-stamp');

  constructor(
    private prisma: PrismaClient,
    private auth: AuthenticationService
  ) {}

  async eligibleUser(userId: string): Promise<EligibleUser | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { address: true, paymentProviderCustomers: true },
    });

    if (!user?.active) {
      return null;
    }

    const { roles, placeholderEmail, restricted } =
      await this.auth.sessionRestriction({
        origin: SessionOrigin.password,
        emailConfirmedAt: null,
        user,
      });

    if (restricted || !hasPermission(CanLoginEditor, roles)) {
      return null;
    }

    return { user, roles, placeholderEmail };
  }

  /**
   * Bound to the credentials the user agreed with. A password change (on any
   * code path) or a 2FA reset changes it, which ends every /mcp connection of
   * the user without each of those places having to remember /mcp.
   */
  stamp({ password, totpSecret }: Pick<User, 'password' | 'totpSecret'>) {
    return createHmac('sha256', this.stampKey)
      .update(`${password}\0${totpSecret ?? ''}`)
      .digest('base64url');
  }

  /** The user, if the grant is theirs, still running, and agreed to with today's credentials. */
  async userForGrant(
    userId: string,
    grantId: string
  ): Promise<EligibleUser | null> {
    const grant = await this.prisma.mcpOAuthArtifact.findUnique({
      where: { model_idHash: { model: 'Grant', idHash: sha256(grantId) } },
    });

    if (
      !grant ||
      grant.accountId !== userId ||
      grant.expiresAt <= new Date() ||
      !grant.stamp
    ) {
      return null;
    }

    const eligible = await this.eligibleUser(userId);

    return eligible && this.stamp(eligible.user) === grant.stamp ?
        eligible
      : null;
  }

  /** The session resolvers see; `mcp:<grant>` in the audit log tells it from an editor session. */
  session(
    { user, roles, placeholderEmail }: EligibleUser,
    {
      grantId,
      expiresAt,
      clientName,
    }: { grantId: string; expiresAt: Date; clientName: string }
  ): UserSession {
    return {
      type: AuthSessionType.User,
      id: `mcp:${grantId}`,
      user,
      roles,
      createdAt: new Date(),
      expiresAt,
      // never the client's token: nothing is passed through
      token: '',
      // signed in through the editor's login
      origin: SessionOrigin.password,
      restricted: false,
      placeholderEmail,
      impersonatedBy: null,
      canImpersonate: false,
      mcpClient: clientName,
    };
  }
}
