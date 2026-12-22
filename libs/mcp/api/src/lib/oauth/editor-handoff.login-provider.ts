import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { LoginProvider, LoginResult } from './login-provider';
import { sha256 } from './oauth-adapter';

const HANDOFF = 'Handoff';
const HANDOFF_TTL_MS = 60_000;

/**
 * Sign-in and consent happen in the editor, with its own login (password,
 * 2FA, staff SSO); nothing here logs anyone in. The editor runs on another
 * domain and cannot see the API's interaction cookie, so after the user
 * approves, the API hands the browser a one-time code (60 s, stored hashed)
 * that it brings back to the interaction. Redeeming it still needs the
 * interaction cookie, so the code is useless in any other browser.
 */
export class EditorHandoffLoginProvider implements LoginProvider {
  constructor(
    private prisma: PrismaClient,
    private urls: { editorUrl: string; issuer: string }
  ) {}

  start(uid: string): string {
    return `${this.urls.editorUrl}/login/mcp/${encodeURIComponent(uid)}`;
  }

  /** Records the approval and returns the URL that hands it back to the interaction. */
  async handoff(
    uid: string,
    userId: string,
    scopes: string[],
    privacyMode: boolean
  ) {
    const code = randomBytes(32).toString('base64url');

    await this.prisma.mcpOAuthArtifact.create({
      data: {
        model: HANDOFF,
        idHash: sha256(code),
        uid,
        accountId: userId,
        payload: { scopes },
        privacyMode,
        expiresAt: new Date(Date.now() + HANDOFF_TTL_MS),
      },
    });

    return `${this.urls.issuer}/interaction/${encodeURIComponent(uid)}/complete?code=${code}`;
  }

  async complete(
    uid: string,
    { code }: Record<string, unknown>
  ): Promise<LoginResult | null> {
    if (typeof code !== 'string' || !code) {
      return null;
    }

    const where = {
      model: HANDOFF,
      idHash: sha256(code),
      uid,
      expiresAt: { gt: new Date() },
    };
    const row = await this.prisma.mcpOAuthArtifact.findFirst({ where });
    // only the request that deletes the row may use it
    const { count } = await this.prisma.mcpOAuthArtifact.deleteMany({ where });

    if (!row?.accountId || count !== 1) {
      return null;
    }

    const { scopes } = row.payload as { scopes: string[] };

    return {
      userId: row.accountId,
      scopes,
      privacyMode: row.privacyMode !== false,
    };
  }
}
