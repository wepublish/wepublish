import { SessionOrigin, User, UserRole } from '@prisma/client';

export enum AuthSessionType {
  User = 'user',
  Token = 'token',
  ApiToken = 'apiToken',
}

export type TokenSession = {
  type: AuthSessionType.Token;
  id: string;
  name: string;
  token: string;
  roles: UserRole[];
};

export type UserSession = {
  type: AuthSessionType.User;
  id: string;
  user: User;
  roles: UserRole[];
  createdAt: Date;
  authenticatedAt?: Date | null;
  expiresAt: Date;
  token: string;
  origin: SessionOrigin;
  restricted: boolean;
  placeholderEmail: boolean;
  impersonatedBy?: string | null;
  canImpersonate?: boolean;
  /** The MCP client a /mcp session acts through; the audit log names it. */
  mcpClient?: string | null;
};

export type ApiTokenSession = {
  type: AuthSessionType.ApiToken;
  id: string;
  name: string;
  token: string;
  /** The token's scopes that its creator still holds. */
  permissions: string[];
  /** The user the token acts on behalf of. */
  createdBy: Pick<User, 'id' | 'email'>;
};

export const EXPIRED_API_TOKEN = 'expired-api-token';

/** The key's creator is gone, inactive or may no longer create keys. */
export const BLOCKED_API_TOKEN = 'blocked-api-token';

export type AuthSession = TokenSession | UserSession | ApiTokenSession;
