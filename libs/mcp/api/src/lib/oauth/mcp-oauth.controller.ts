import { All, Controller, Get, Inject, Logger, Req, Res } from '@nestjs/common';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';
import { Public } from '@wepublish/authentication/api';
import { McpConfig } from '../mcp.config';
import {
  McpRateLimiter,
  rateLimitAddress,
  RETRY_AFTER_SECONDS,
} from '../rate-limit/mcp-rate-limiter';
import {
  MCP_CONFIG,
  McpClientPausedError,
  McpOAuthService,
} from './mcp-oauth.service';

const MAX_URL_LENGTH = 4096;
const TOKEN_ENDPOINT = /^\/oauth\/token(?:[/?]|$)/i;

/**
 * The authorization server's HTTP surface. Declared before the catch-all,
 * the interaction routes are ours; everything else below /oauth is
 * oidc-provider's.
 */
@Controller()
export class McpOAuthController {
  private logger = new Logger('McpOAuth');

  constructor(
    @Inject(MCP_CONFIG) private config: McpConfig,
    private oauth: McpOAuthService,
    private limiter: McpRateLimiter
  ) {}

  /** RFC 8414 location for an issuer with a path. */
  @Public()
  @Get('.well-known/oauth-authorization-server/oauth')
  async metadata(@Req() req: NodeRequest, @Res() res: NodeResponse) {
    await this.run(req, res, () =>
      this.oauth.handle(req, res, '/.well-known/oauth-authorization-server')
    );
  }

  @Public()
  @Get('oauth/interaction/:uid')
  async start(@Req() req: NodeRequest, @Res() res: NodeResponse) {
    await this.run(req, res, () => this.oauth.startInteraction(req, res));
  }

  @Public()
  @Get('oauth/interaction/:uid/complete')
  async complete(@Req() req: NodeRequest, @Res() res: NodeResponse) {
    await this.run(req, res, () =>
      this.oauth.completeInteraction(
        req,
        res,
        String(req.params['uid']),
        req.query ?? {}
      )
    );
  }

  @Public()
  @Get('oauth/interaction/:uid/abort')
  async abort(@Req() req: NodeRequest, @Res() res: NodeResponse) {
    await this.run(req, res, () => this.oauth.abortInteraction(req, res));
  }

  @Public()
  @All('oauth/*path')
  async provider(@Req() req: NodeRequest, @Res() res: NodeResponse) {
    const url = req.originalUrl ?? req.url ?? '/oauth';

    await this.run(req, res, () =>
      this.oauth.handle(req, res, url.slice('/oauth'.length) || '/')
    );
  }

  private async run(
    req: NodeRequest,
    res: NodeResponse,
    work: () => Promise<unknown>
  ) {
    const address = rateLimitAddress(req);
    const allowed =
      TOKEN_ENDPOINT.test(req.originalUrl ?? req.url ?? '') ?
        this.limiter.allow(
          `oauth-token:${address}`,
          this.config.oauthTokenRateLimitPerMinute
        )
      : this.limiter.allow(
          `oauth:${address}`,
          this.config.oauthRateLimitPerMinute
        );

    if (!(await allowed)) {
      res.setHeader('retry-after', RETRY_AFTER_SECONDS);

      return plain(res, 429, 'Too many requests. Try again in a minute.');
    }

    if ((req.originalUrl ?? req.url ?? '').length > MAX_URL_LENGTH) {
      return plain(res, 414, 'This request is too long.');
    }

    try {
      await work();
    } catch (error) {
      if (error instanceof McpClientPausedError) {
        return plain(res, 403, error.message);
      }

      // interactionDetails throws when the interaction cookie is gone or expired
      this.logger.warn(`OAuth interaction failed: ${(error as Error)?.name}`);

      if (!res.headersSent) {
        plain(
          res,
          400,
          'This sign-in request has expired or was opened in another browser. Start again from the client.'
        );
      }
    }
  }
}

function plain(res: NodeResponse, status: number, message: string) {
  res.statusCode = status;
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.end(message);
}
