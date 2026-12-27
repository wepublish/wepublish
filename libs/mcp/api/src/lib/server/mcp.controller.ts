import {
  All,
  Controller,
  Get,
  Inject,
  Logger,
  Optional,
  Req,
  Res,
} from '@nestjs/common';
import type { AuthInfo } from '@modelcontextprotocol/server';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';
import { ChecksOwnToken, Public } from '@wepublish/authentication/api';
import { createHash } from 'node:crypto';
import { McpLoadLimits, readMcpLoadLimits } from '../load/limits';
import { McpLoadService } from '../load/mcp-load.service';
import { MCP_READ_SCOPE, McpConfig, mcpScopes } from '../mcp.config';
import {
  MCP_CONFIG,
  McpOAuthService,
  VerifiedToken,
} from '../oauth/mcp-oauth.service';
import {
  McpRateLimiter,
  rateLimitAddress,
  RETRY_AFTER_SECONDS,
  SOON_RETRY_AFTER_SECONDS,
} from '../rate-limit/mcp-rate-limiter';
import { McpServerService } from './mcp-server.service';

@Controller()
export class McpController {
  private logger = new Logger('McpController');
  private limits: McpLoadLimits = readMcpLoadLimits(process.env);

  constructor(
    @Inject(MCP_CONFIG) private config: McpConfig,
    private oauth: McpOAuthService,
    private server: McpServerService,
    private limiter: McpRateLimiter,
    @Optional() private load?: McpLoadService
  ) {}

  private get metadataUrl() {
    return `${this.config.hostURL}/.well-known/oauth-protected-resource/mcp`;
  }

  /** RFC 9728. Clients ask the path-suffixed URL first, then the root one. */
  @Public()
  @Get([
    '.well-known/oauth-protected-resource/mcp',
    '.well-known/oauth-protected-resource',
  ])
  protectedResource() {
    return {
      resource: this.config.resource,
      authorization_servers: [this.config.issuer],
      scopes_supported: mcpScopes(this.config),
      bearer_methods_supported: ['header'],
      resource_name: `We.Publish ${new URL(this.config.hostURL).host}`,
    };
  }

  @Public()
  @ChecksOwnToken()
  @All('mcp')
  async mcp(@Req() req: NodeRequest, @Res() res: NodeResponse) {
    const origin = req.headers.origin;

    // MCP spec: an Origin that is present and not ours is refused
    if (
      origin &&
      origin !== new URL(this.config.hostURL).origin &&
      !this.config.allowedOrigins.includes(origin)
    ) {
      return send(res, 403, { error: 'origin_not_allowed' });
    }

    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    let caller: VerifiedToken | null;

    if (
      token &&
      !(await this.limiter.allow(
        `mcp-token:${createHash('sha256').update(token).digest('base64url')}`,
        2 * this.config.rateLimitPerMinute,
        { shared: false }
      ))
    ) {
      return tooMany(res);
    }

    try {
      caller = await this.oauth.verifyAccessToken(token);
    } catch (error) {
      this.logger.error(`Token check failed: ${(error as Error)?.name}`);

      return send(res, 503, { error: 'temporarily_unavailable' });
    }

    if (!caller) {
      if (
        token &&
        !(await this.limiter.allow(
          `mcp-failed:${rateLimitAddress(req)}`,
          this.config.rateLimitPerMinute
        ))
      ) {
        return tooMany(res);
      }

      res.setHeader(
        'www-authenticate',
        `Bearer resource_metadata="${this.metadataUrl}", scope="${mcpScopes(this.config).join(' ')}"${
          token ? ', error="invalid_token"' : ''
        }`
      );

      return send(res, 401, {
        error: token ? 'invalid_token' : 'unauthorized',
      });
    }

    if (!caller.scopes.includes(MCP_READ_SCOPE)) {
      res.setHeader(
        'www-authenticate',
        `Bearer error="insufficient_scope", scope="${MCP_READ_SCOPE}", resource_metadata="${this.metadataUrl}"`
      );

      return send(res, 403, { error: 'insufficient_scope' });
    }

    if (
      !(await this.limiter.allow(
        `mcp:${caller.session.user.id}`,
        this.config.rateLimitPerMinute
      ))
    ) {
      this.load?.record(caller.clientId, 'refused');

      return tooMany(res);
    }

    for (const [key, perMinute] of [
      [`mcp-client:${caller.clientId}`, this.limits.clientRateLimitPerMinute],
      ['mcp-total', this.limits.totalRateLimitPerMinute],
    ] as const) {
      if (!(await this.limiter.allow(key, perMinute, { shared: false }))) {
        this.load?.record(caller.clientId, 'refused');

        return tooMany(res, SOON_RETRY_AFTER_SECONDS);
      }
    }

    if (Array.isArray(req.body)) {
      return send(res, 400, {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Send one message per request.' },
      });
    }

    await this.forward(req, res, {
      token: token as string,
      clientId: caller.clientId,
      scopes: caller.scopes,
      expiresAt: caller.expiresAt,
      resource: new URL(this.config.resource),
      extra: { caller },
    });
  }

  /** node:http to the SDK's fetch-shaped handler and back. */
  private async forward(
    req: NodeRequest,
    res: NodeResponse,
    authInfo: AuthInfo
  ) {
    const abort = new AbortController();
    res.on('close', () => abort.abort());

    const headers = new Headers();

    for (const [name, value] of Object.entries(req.headers)) {
      if (value !== undefined && name !== 'authorization') {
        [value].flat().forEach(item => headers.append(name, item));
      }
    }

    const response = await this.server.handler.fetch(
      new Request(
        new URL(req.originalUrl ?? req.url ?? '/mcp', this.config.hostURL),
        {
          method: req.method,
          headers,
          signal: abort.signal,
        }
      ),
      { authInfo, parsedBody: req.body }
    );

    res.statusCode = response.status;
    response.headers.forEach((value, name) => res.setHeader(name, value));

    try {
      for await (const chunk of response.body ?? []) {
        res.write(chunk);
      }

      res.end();
    } catch (error) {
      if (!abort.signal.aborted) {
        this.logger.warn(`/mcp answer broke off: ${(error as Error)?.name}`);
      }

      res.destroy();
    }
  }
}

function tooMany(res: NodeResponse, retryAfter = RETRY_AFTER_SECONDS) {
  res.setHeader('retry-after', retryAfter);
  send(res, 429, { error: 'rate_limited' });
}

function send(res: NodeResponse, status: number, body: object) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(body));
}
