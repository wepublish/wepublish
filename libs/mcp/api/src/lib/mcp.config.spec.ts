import { McpAccess } from '@prisma/client';
import {
  accessOf,
  isMcpEnabled,
  mcpDisabledBy,
  mcpScopes,
  readMcpConfig,
} from './mcp.config';

const base = {
  HOST_URL: 'https://api.example.com/',
  EDITOR_URL: 'https://editor.example.com',
};

describe('isMcpEnabled', () => {
  it.each([
    [undefined, true],
    ['', true],
    ['false', true],
    ['true', false],
    ['1', false],
    ['yes', false],
  ])('MCP_DISABLED=%s makes it %s', (value, expected) => {
    expect(isMcpEnabled({ ...base, MCP_DISABLED: value })).toBe(expected);
  });

  it.each(['HOST_URL', 'EDITOR_URL'])(
    'stays off without %s, so the API still starts',
    name => {
      expect(isMcpEnabled({ ...base, [name]: undefined })).toBe(false);
      expect(isMcpEnabled({ ...base, [name]: ' ' })).toBe(false);
    }
  );
});

describe('readMcpConfig', () => {
  it('has safe defaults: short-lived tokens, limits on', () => {
    expect(readMcpConfig(base)).toEqual({
      writeEnabled: true,
      hostURL: 'https://api.example.com',
      editorURL: 'https://editor.example.com',
      issuer: 'https://api.example.com/oauth',
      resource: 'https://api.example.com/mcp',
      accessTokenTtlSeconds: 3600,
      refreshTokenTtlSeconds: 30 * 24 * 3600,
      maxDepth: 10,
      maxComplexity: 5000,
      timeoutMs: 15_000,
      maxResponseBytes: 40_000,
      rateLimitPerMinute: 120,
      oauthRateLimitPerMinute: 30,
      oauthTokenRateLimitPerMinute: 600,
      allowedOrigins: [],
    });
  });

  it.each([
    ['https://example.com/', 'https://example.com'],
    [undefined, undefined],
    ['', undefined],
    ['example.com', undefined],
  ])('knows the website %s only if it is a URL', (value, expected) => {
    expect(readMcpConfig({ ...base, WEBSITE_URL: value }).websiteURL).toBe(
      expected
    );
  });

  it.each([
    [undefined, true],
    ['', true],
    ['true', true],
    ['false', false],
    ['0', false],
    ['no', false],
  ])('MCP_WRITE_ENABLED=%s makes writing %s', (value, expected) => {
    expect(
      readMcpConfig({ ...base, MCP_WRITE_ENABLED: value }).writeEnabled
    ).toBe(expected);
  });

  it('reads every setting from the environment', () => {
    expect(
      readMcpConfig({
        ...base,
        MCP_WRITE_ENABLED: 'false',
        MCP_ACCESS_TOKEN_TTL_SECONDS: '600',
        MCP_REFRESH_TOKEN_TTL_DAYS: '7',
        MCP_MAX_DEPTH: '5',
        MCP_MAX_COMPLEXITY: '200',
        MCP_TIMEOUT_MS: '2000',
        MCP_MAX_RESPONSE_BYTES: '5000',
        MCP_RATE_LIMIT_PER_MINUTE: '10',
        MCP_OAUTH_RATE_LIMIT_PER_MINUTE: '5',
        MCP_OAUTH_TOKEN_RATE_LIMIT_PER_MINUTE: '50',
        MCP_ALLOWED_ORIGINS: 'https://a.example.com, https://b.example.com',
      })
    ).toMatchObject({
      writeEnabled: false,
      accessTokenTtlSeconds: 600,
      refreshTokenTtlSeconds: 7 * 24 * 3600,
      maxDepth: 5,
      maxComplexity: 200,
      timeoutMs: 2000,
      maxResponseBytes: 5000,
      rateLimitPerMinute: 10,
      oauthRateLimitPerMinute: 5,
      oauthTokenRateLimitPerMinute: 50,
      allowedOrigins: ['https://a.example.com', 'https://b.example.com'],
    });
  });

  it('refuses to start without the urls it binds tokens to', () => {
    expect(() => readMcpConfig({ EDITOR_URL: base.EDITOR_URL })).toThrow(
      'HOST_URL'
    );
    expect(() => readMcpConfig({ HOST_URL: base.HOST_URL })).toThrow(
      'EDITOR_URL'
    );
  });

  it.each(['0', '-1', 'abc', '1.5'])(
    'refuses a limit that is not a positive integer: %s',
    value => {
      expect(() => readMcpConfig({ ...base, MCP_MAX_DEPTH: value })).toThrow(
        'MCP_MAX_DEPTH'
      );
    }
  );
});

describe('mcpDisabledBy', () => {
  it.each([
    [{}, undefined],
    [{ MCP_DISABLED: 'true' }, 'MCP_DISABLED'],
    [{ HOST_URL: '' }, 'HOST_URL'],
    [{ EDITOR_URL: undefined }, 'EDITOR_URL'],
    [{ EDITOR_URL: 'editor.example.com' }, 'EDITOR_URL'],
    [{ HOST_URL: 'localhost:4000' }, 'HOST_URL'],
  ])('names the variable that keeps MCP off: %j', (env, name) => {
    expect(mcpDisabledBy({ ...base, ...env })).toBe(name);
    expect(isMcpEnabled({ ...base, ...env })).toBe(!name);
  });
});

describe('mcpScopes', () => {
  it('offers the writing scopes only while writing is switched on', () => {
    expect(mcpScopes({ writeEnabled: false })).toEqual(['mcp:read']);
    expect(mcpScopes({ writeEnabled: true })).toEqual([
      'mcp:read',
      'mcp:write',
      'mcp:dangerous',
    ]);
  });

  it.each([
    [McpAccess.read, ['mcp:read']],
    [McpAccess.write, ['mcp:read', 'mcp:write']],
    [McpAccess.dangerous, ['mcp:read', 'mcp:write', 'mcp:dangerous']],
  ])('offers a client limited to %s only %j', (maxAccess, scopes) => {
    expect(mcpScopes({ writeEnabled: true }, maxAccess)).toEqual(scopes);
    expect(mcpScopes({ writeEnabled: false }, maxAccess)).toEqual(['mcp:read']);
  });
});

describe('accessOf', () => {
  it.each([
    [['mcp:read'], McpAccess.read],
    [['mcp:write'], McpAccess.write],
    [['mcp:read', 'mcp:write'], McpAccess.write],
    [['mcp:dangerous'], McpAccess.dangerous],
    [['mcp:dangerous', 'mcp:read'], McpAccess.dangerous],
    [['offline_access', 'mcp:admin'], undefined],
    [[], undefined],
  ])('takes the highest level named in %j', (scopes, access) => {
    expect(accessOf(scopes)).toBe(access);
  });
});
