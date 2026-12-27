import { Injectable } from '@nestjs/common';
import {
  McpOAuthArtifact,
  PrismaClient,
  SessionOrigin,
  User,
  UserRole,
} from '@prisma/client';
import {
  AuthenticationService,
  AuthSessionType,
  UserSession,
} from '@wepublish/authentication/api';
import { CanLoginEditor } from '@wepublish/permissions';
import { hasPermission } from '@wepublish/permissions/api';
import { WEPUBLISH_LOGIN_SESSION_MS } from '@wepublish/session/api';
import { createHmac } from 'node:crypto';
import { sha256 } from '../oauth/oauth-adapter';
import { deriveKey } from '../oauth/derive-key';

type EligibleUser = {
  user: User;
  roles: UserRole[];
  placeholderEmail: boolean;
  stamp: string;
};

const PEOPLE_AT_ONCE = 10;

export const hasTwoFactor = ({
  totpEnabled,
  totpExempt,
  wepublishLoginSubject,
}: Pick<User, 'totpEnabled' | 'totpExempt' | 'wepublishLoginSubject'>) =>
  totpEnabled || totpExempt || !!wepublishLoginSubject;

export const grantEnd = (
  { createdAt, expiresAt }: Pick<McpOAuthArtifact, 'createdAt' | 'expiresAt'>,
  { wepublishLoginSubject }: Pick<User, 'wepublishLoginSubject'>
) =>
  new Date(
    Math.min(
      expiresAt.getTime(),
      wepublishLoginSubject ?
        createdAt.getTime() + WEPUBLISH_LOGIN_SESSION_MS
      : Infinity
    )
  );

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
    const found = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { address: true, paymentProviderCustomers: true },
      omit: { password: false, totpSecret: false },
    });

    if (!found?.active) {
      return null;
    }

    const { password, totpSecret, ...rest } = found;
    const user = rest as unknown as User;

    const { roles, placeholderEmail, restricted } =
      await this.auth.sessionRestriction({
        origin: SessionOrigin.password,
        emailConfirmedAt: null,
        user,
      });

    if (restricted || !hasPermission(CanLoginEditor, roles)) {
      return null;
    }

    return {
      user,
      roles,
      placeholderEmail,
      stamp: this.stamp(
        user.email,
        password,
        user.totpEnabled ? totpSecret : null,
        user.wepublishLoginSubject
      ),
    };
  }

  /**
   * Bound to the credentials the user agreed with. A new email address or
   * password (on any code path), a 2FA reset or a takeover by We.Publish login
   * changes it, which ends every /mcp connection of the user without each of
   * those places having to remember /mcp.
   */
  private stamp(...credentials: (string | null)[]) {
    return createHmac('sha256', this.stampKey)
      .update(credentials.map(credential => credential ?? '').join('\0'))
      .digest('base64url');
  }

  /** The user, if the grant is theirs, still running, and agreed to with today's credentials. */
  async userForGrant(
    userId: string,
    grantId: string
  ): Promise<(EligibleUser & { privacyMode: boolean }) | null> {
    const grant = await this.prisma.mcpOAuthArtifact.findUnique({
      where: { model_idHash: { model: 'Grant', idHash: sha256(grantId) } },
    });

    const eligible =
      grant?.accountId === userId ? await this.userOfRunning(grant) : null;

    return (
      eligible && { ...eligible, privacyMode: grant?.privacyMode !== false }
    );
  }

  async running(grants: McpOAuthArtifact[]): Promise<boolean[]> {
    const ids = [...new Set(grants.map(({ accountId }) => accountId ?? ''))];
    const people = new Map<string, EligibleUser | null>();

    for (let start = 0; start < ids.length; start += PEOPLE_AT_ONCE) {
      await Promise.all(
        ids
          .slice(start, start + PEOPLE_AT_ONCE)
          .map(async id => people.set(id, await this.eligibleUser(id)))
      );
    }

    return grants.map(grant =>
      this.stillRuns(grant, people.get(grant.accountId ?? '') ?? null)
    );
  }

  private async userOfRunning(
    grant: McpOAuthArtifact
  ): Promise<EligibleUser | null> {
    const eligible =
      grant.accountId && grant.stamp ?
        await this.eligibleUser(grant.accountId)
      : null;

    return this.stillRuns(grant, eligible) ? eligible : null;
  }

  private stillRuns(grant: McpOAuthArtifact, eligible: EligibleUser | null) {
    return (
      !!eligible &&
      eligible.stamp === grant.stamp &&
      hasTwoFactor(eligible.user) &&
      grantEnd(grant, eligible.user) > new Date()
    );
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
