import { OperationRefused } from '../graphql/operation-guard';
import { Env, positiveInt } from '../mcp.config';

export type McpLoadLimits = {
  maxRunningTools: number;
  maxRunningToolsPerUser: number;
  totalRateLimitPerMinute: number;
  clientRateLimitPerMinute: number;
  statementTimeoutMs: number;
};

const MAX_STATEMENT_TIMEOUT_MS = 2_147_483_647;
const HOLD_AT_MOST_TIMEOUTS = 10;

export const BUSY =
  'Too much is running at the moment; nothing was done. Wait a moment, then try again.';

export const CANCELLED = 'The application hung up, so the rest was not done.';

export class LoadRefused extends OperationRefused {}

const statementTimeoutOf = (env: Env) => {
  const value = Number(env['DATABASE_STATEMENT_TIMEOUT_MS']?.trim() || 0);

  return (
      Number.isInteger(value) && value > 0 && value <= MAX_STATEMENT_TIMEOUT_MS
    ) ?
      value
    : 0;
};

export function readMcpLoadLimits(env: Env): McpLoadLimits {
  const totalRateLimitPerMinute = positiveInt(
    env,
    'MCP_TOTAL_RATE_LIMIT_PER_MINUTE',
    600
  );

  return {
    maxRunningTools: positiveInt(env, 'MCP_MAX_RUNNING_TOOLS', 4),
    maxRunningToolsPerUser: positiveInt(
      env,
      'MCP_MAX_RUNNING_TOOLS_PER_USER',
      2
    ),
    totalRateLimitPerMinute,
    clientRateLimitPerMinute: positiveInt(
      env,
      'MCP_CLIENT_RATE_LIMIT_PER_MINUTE',
      Math.max(1, Math.floor(totalRateLimitPerMinute / 2))
    ),
    statementTimeoutMs: statementTimeoutOf(env),
  };
}

export const holdMsFor = ({
  timeoutMs,
  statementTimeoutMs,
}: {
  timeoutMs: number;
  statementTimeoutMs: number;
}) =>
  Math.max(timeoutMs * HOLD_AT_MOST_TIMEOUTS, statementTimeoutMs + timeoutMs);
