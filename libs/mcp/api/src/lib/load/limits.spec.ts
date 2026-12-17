import { OperationRefused } from '../graphql/operation-guard';
import { holdMsFor, LoadRefused, readMcpLoadLimits } from './limits';

describe('readMcpLoadLimits', () => {
  it('has the defaults the owner chose', () => {
    expect(readMcpLoadLimits({})).toEqual({
      maxRunningTools: 4,
      maxRunningToolsPerUser: 2,
      totalRateLimitPerMinute: 600,
      clientRateLimitPerMinute: 300,
      statementTimeoutMs: 0,
    });
  });

  it('reads every setting from the environment', () => {
    expect(
      readMcpLoadLimits({
        MCP_MAX_RUNNING_TOOLS: '8',
        MCP_MAX_RUNNING_TOOLS_PER_USER: '3',
        MCP_TOTAL_RATE_LIMIT_PER_MINUTE: '1200',
        MCP_CLIENT_RATE_LIMIT_PER_MINUTE: '900',
        DATABASE_STATEMENT_TIMEOUT_MS: '30000',
      })
    ).toEqual({
      maxRunningTools: 8,
      maxRunningToolsPerUser: 3,
      totalRateLimitPerMinute: 1200,
      clientRateLimitPerMinute: 900,
      statementTimeoutMs: 30_000,
    });
  });

  it.each([
    ['1000', 500],
    ['101', 50],
    ['1', 1],
  ])(
    'gives one client half of a total of %s unless told otherwise',
    (total, perClient) => {
      expect(
        readMcpLoadLimits({ MCP_TOTAL_RATE_LIMIT_PER_MINUTE: total })
          .clientRateLimitPerMinute
      ).toBe(perClient);
    }
  );

  it.each(['0', '-1', '1.5', 'many'])(
    'refuses to start with %s as a limit',
    value => {
      expect(() => readMcpLoadLimits({ MCP_MAX_RUNNING_TOOLS: value })).toThrow(
        'MCP_MAX_RUNNING_TOOLS'
      );
    }
  );

  it.each(['', '0', 'off', '-5', '2147483648'])(
    'reads the database setting %s as no statement timeout, like the database does',
    value => {
      expect(
        readMcpLoadLimits({ DATABASE_STATEMENT_TIMEOUT_MS: value })
          .statementTimeoutMs
      ).toBe(0);
    }
  );
});

describe('holdMsFor', () => {
  it('holds a slot ten timeouts long, as before', () => {
    expect(holdMsFor({ timeoutMs: 15_000, statementTimeoutMs: 60_000 })).toBe(
      150_000
    );
    expect(holdMsFor({ timeoutMs: 15_000, statementTimeoutMs: 0 })).toBe(
      150_000
    );
  });

  it('never takes a slot back while one database statement may still run', () => {
    expect(holdMsFor({ timeoutMs: 15_000, statementTimeoutMs: 300_000 })).toBe(
      315_000
    );
  });
});

describe('LoadRefused', () => {
  it('is answered like any other refusal', () => {
    expect(new LoadRefused('busy')).toBeInstanceOf(OperationRefused);
  });
});
