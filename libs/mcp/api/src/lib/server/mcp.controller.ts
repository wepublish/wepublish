import { All, Controller, Get, Inject, Logger, Req, Res } from '@nestjs/common';
import type { AuthInfo } from '@modelcontextprotocol/server';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';
import { Public } from '@wepublish/authentication/api';
import { clientAddress } from '@wepublish/utils/api/client-address';
import { MCP_READ_SCOPE, McpConfig, mcpScopes } from '../mcp.config';
import { MCP_CONFIG, McpOAuthService } from '../oauth/mcp-oauth.service';
import { McpRateLimiter } from '../rate-limit/mcp-rate-limiter';
import { McpServerService } from './mcp-server.service';

@Controller()
export class McpController {
  private logger = new Logger('McpController');

  constructor(
    @Inject(MCP_CONFIG) private config: McpConfig,
    private oauth: McpOAuthService,
    private server: McpServerService,
    private limiter: McpRateLimiter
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
    const caller = await this.oauth.verifyAccessToken(token);

    if (!caller) {
      // Only the bad tokens of an address are limited, and only after the
      // lookup: one client sends the requests of all its users from the same
      // few addresses, so a good token must never wait for someone's bad one.
      if (
        token &&
        !(await this.limiter.allow(
          `mcp-failed:${clientAddress(req)}`,
          this.config.rateLimitPerMinute
        ))
      ) {
        return send(res, 429, { error: 'rate_limited' });
      }

      res.setHeader(
        'www-authenticate',
        `Bearer resource_metadata="${this.metadataUrl}", scope="${MCP_READ_SCOPE}"${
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
      return send(res, 429, { error: 'rate_limited' });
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

function send(res: NodeResponse, status: number, body: object) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(body));
}
