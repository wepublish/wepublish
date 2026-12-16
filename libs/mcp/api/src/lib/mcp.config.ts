import { McpAccess } from '@prisma/client';

export type McpConfig = {
  writeEnabled: boolean;
  hostURL: string;
  editorURL: string;
  /** The OAuth issuer. Not the bare host: `/.well-known/openid-configuration` there belongs to the session JWTs. */
  issuer: string;
  /** The one resource tokens are issued for (RFC 8707 audience). */
  resource: string;
  accessTokenTtlSeconds: number;
  /** Also the grant's lifetime: a connection must sign in again after it. */
  refreshTokenTtlSeconds: number;
  maxDepth: number;
  maxComplexity: number;
  timeoutMs: number;
  maxResponseBytes: number;
  rateLimitPerMinute: number;
  oauthRateLimitPerMinute: number;
  oauthTokenRateLimitPerMinute: number;
  allowedOrigins: string[];
};

type Env = Record<string, string | undefined>;

export const MCP_READ_SCOPE = 'mcp:read';
export const MCP_WRITE_SCOPE = 'mcp:write';
export const MCP_DANGEROUS_SCOPE = 'mcp:dangerous';

export const isMcpEnabled = (env: Env) =>
  ['', 'false'].includes(env['MCP_DISABLED']?.trim() ?? '') &&
  ['HOST_URL', 'EDITOR_URL'].every(name => env[name]?.trim());

const requiredURL = (env: Env, name: string) => {
  const value = env[name]?.trim();

  if (!value) {
    throw new Error(`${name} must be set for /mcp`);
  }

  return new URL(value).toString().replace(/\/+$/, '');
};

const positiveInt = (env: Env, name: string, fallback: number) => {
  const raw = env[name]?.trim();

  if (!raw) {
    return fallback;
  }

  const value = Number(raw);

  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`);
  }

  return value;
};

export function readMcpConfig(env: Env): McpConfig {
  const hostURL = requiredURL(env, 'HOST_URL');
  const editorURL = requiredURL(env, 'EDITOR_URL');

  return {
    writeEnabled: ['', 'true'].includes(env['MCP_WRITE_ENABLED']?.trim() ?? ''),
    hostURL,
    editorURL,
    issuer: `${hostURL}/oauth`,
    resource: `${hostURL}/mcp`,
    accessTokenTtlSeconds: positiveInt(
      env,
      'MCP_ACCESS_TOKEN_TTL_SECONDS',
      3600
    ),
    refreshTokenTtlSeconds:
      positiveInt(env, 'MCP_REFRESH_TOKEN_TTL_DAYS', 30) * 24 * 3600,
    maxDepth: positiveInt(env, 'MCP_MAX_DEPTH', 10),
    maxComplexity: positiveInt(env, 'MCP_MAX_COMPLEXITY', 1000),
    timeoutMs: positiveInt(env, 'MCP_TIMEOUT_MS', 15_000),
    maxResponseBytes: positiveInt(env, 'MCP_MAX_RESPONSE_BYTES', 100_000),
    rateLimitPerMinute: positiveInt(env, 'MCP_RATE_LIMIT_PER_MINUTE', 120),
    oauthRateLimitPerMinute: positiveInt(
      env,
      'MCP_OAUTH_RATE_LIMIT_PER_MINUTE',
      30
    ),
    oauthTokenRateLimitPerMinute: positiveInt(
      env,
      'MCP_OAUTH_TOKEN_RATE_LIMIT_PER_MINUTE',
      600
    ),
    allowedOrigins: (env['MCP_ALLOWED_ORIGINS'] ?? '')
      .split(',')
      .map(origin => origin.trim())
      .filter(Boolean),
  };
}

const SCOPES_OF_ACCESS: Record<McpAccess, string[]> = {
  read: [MCP_READ_SCOPE],
  write: [MCP_READ_SCOPE, MCP_WRITE_SCOPE],
  dangerous: [MCP_READ_SCOPE, MCP_WRITE_SCOPE, MCP_DANGEROUS_SCOPE],
};

export const mcpScopes = (
  { writeEnabled }: Pick<McpConfig, 'writeEnabled'>,
  maxAccess: McpAccess = McpAccess.dangerous
) => SCOPES_OF_ACCESS[writeEnabled ? maxAccess : McpAccess.read];
