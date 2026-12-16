import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import {
  AuthSession,
  AuthSessionType,
  UserSession,
} from '@wepublish/authentication/api';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Provider } from 'oidc-provider';
import { McpAccountService } from '../accounts/mcp-account.service';
import { MCP_READ_SCOPE, McpConfig, mcpScopes } from '../mcp.config';
import { EditorHandoffLoginProvider } from './editor-handoff.login-provider';
import { sha256 } from './oauth-adapter';
import { createOAuthProvider } from './oauth-provider';

export const MCP_CONFIG = Symbol('MCP_CONFIG');

type Req = IncomingMessage & { originalUrl?: string };

export type VerifiedToken = {
  session: UserSession;
  scopes: string[];
  clientId: string;
  /** Seconds since the epoch. */
  expiresAt: number;
};

export type AuthorizationRequest = {
  clientName: string;
  /** The host of this We.Publish instance, as the consent page shows it. */
  instance: string;
  scopes: string[];
  abortUrl: string;
};

const splitScope = (scope: unknown) =>
  typeof scope === 'string' ? scope.split(' ').filter(Boolean) : [];

// The authorization endpoint, as the provider sees it. It takes GET only
// (`enableHttpPostMethods` is off), so the query is the whole request.
const AUTHORIZATION_REQUEST = /^\/auth\/?(?:\?|$)/i;

@Injectable()
export class McpOAuthService {
  readonly provider: Provider;
  private callback: ReturnType<Provider['callback']>;

  constructor(
    @Inject(MCP_CONFIG) private config: McpConfig,
    private prisma: PrismaClient,
    private accounts: McpAccountService,
    private login: EditorHandoffLoginProvider
  ) {
    this.provider = createOAuthProvider({ config, prisma, accounts });
    this.callback = this.provider.callback();
  }

  /** Hands a request to the provider as if it were mounted at /oauth. */
  handle(req: Req, res: ServerResponse, path: string) {
    const url = this.withReadScope(path);

    this.trustHostUrl(req);
    req.originalUrl = `/oauth${url}`;
    req.url = url;

    return this.callback(req, res);
  }

  /**
   * Every connection reads: /mcp refuses a token without mcp:read, and the
   * provider issues only scopes the request itself names. Without this, a
   * request that leaves it out ends in access_denied after the user allowed
   * reading, or in a token /mcp refuses.
   */
  private withReadScope(path: string) {
    if (!AUTHORIZATION_REQUEST.test(path)) {
      return path;
    }

    const url = new URL(path, this.config.hostURL);
    const requested = url.searchParams.getAll('scope');

    // a repeated parameter is the provider's to refuse
    if (
      requested.length > 1 ||
      splitScope(requested[0]).includes(MCP_READ_SCOPE)
    ) {
      return path;
    }

    url.searchParams.set(
      'scope',
      [MCP_READ_SCOPE, ...splitScope(requested[0])].join(' ')
    );

    return `${url.pathname}${url.search}`;
  }

  /** The provider asks us to sign the user in: send them to the editor. */
  async startInteraction(req: Req, res: ServerResponse) {
    const { uid } = await this.details(req, res);

    redirect(res, this.login.start(uid));
  }

  /** The browser is back from the editor with the handoff code. */
  async completeInteraction(
    req: Req,
    res: ServerResponse,
    query: Record<string, unknown>
  ) {
    const details = await this.details(req, res);
    const result = await this.login.complete(details.uid, query);
    const eligible =
      result && (await this.accounts.eligibleUser(result.userId));

    if (!result || !eligible) {
      return this.provider.interactionFinished(
        req,
        res,
        {
          error: 'access_denied',
          error_description: 'The sign-in could not be confirmed.',
        },
        { mergeWithLastSubmission: false }
      );
    }

    const grant = new this.provider.Grant({
      accountId: result.userId,
      clientId: String(details.params['client_id']),
    });
    grant.addResourceScope(
      this.config.resource,
      this.grantable(result.scopes).join(' ')
    );

    // no meaning of its own here, but the consent prompt asks for it once requested
    if (splitScope(details.params['scope']).includes('offline_access')) {
      grant.addOIDCScope('offline_access');
    }

    const grantId = await grant.save();

    await this.prisma.mcpOAuthArtifact.update({
      where: { model_idHash: { model: 'Grant', idHash: sha256(grantId) } },
      data: { stamp: this.accounts.stamp(eligible.user) },
    });

    return this.provider.interactionFinished(
      req,
      res,
      { login: { accountId: result.userId }, consent: { grantId } },
      { mergeWithLastSubmission: false }
    );
  }

  async abortInteraction(req: Req, res: ServerResponse) {
    await this.details(req, res);

    return this.provider.interactionFinished(
      req,
      res,
      {
        error: 'access_denied',
        error_description: 'The user did not allow the connection.',
      },
      { mergeWithLastSubmission: false }
    );
  }

  /** What the editor's consent page shows; null once the request is gone. */
  async authorizationRequest(
    uid: string
  ): Promise<AuthorizationRequest | null> {
    const interaction = await this.provider.Interaction.find(uid);
    const client =
      interaction &&
      (await this.provider.Client.find(
        String(interaction.params['client_id'])
      ));

    if (!interaction || !client) {
      return null;
    }

    return {
      clientName: client.metadata().client_name ?? client.clientId,
      instance: new URL(this.config.hostURL).host,
      scopes: this.grantable(splitScope(interaction.params['scope'])),
      abortUrl: `${this.config.issuer}/interaction/${encodeURIComponent(uid)}/abort`,
    };
  }

  /** The user allowed the connection in the editor; returns where the browser goes next. */
  async approve(uid: string, session: AuthSession | null | undefined) {
    if (
      session?.type !== AuthSessionType.User ||
      session.impersonatedBy ||
      session.restricted
    ) {
      throw new ForbiddenException(
        'Sign in with your own account to allow a connection.'
      );
    }

    const request = await this.authorizationRequest(uid);

    if (!request) {
      throw new NotFoundException(
        'This connection request has expired. Start again from the client.'
      );
    }

    if (!(await this.accounts.eligibleUser(session.user.id))) {
      throw new ForbiddenException(
        'Only users who may sign in to the editor can connect.'
      );
    }

    return this.login.handoff(uid, session.user.id, request.scopes);
  }

  /**
   * Who is calling /mcp. The provider only checks the token itself, so the
   * audience, the grant, the client and the user are checked here, and the
   * user's roles come fresh from the database.
   */
  async verifyAccessToken(
    token: string | undefined
  ): Promise<VerifiedToken | null> {
    if (!token) {
      return null;
    }

    const accessToken = await this.provider.AccessToken.find(token).catch(
      () => undefined
    );

    if (!accessToken?.clientId || accessToken.isExpired || !accessToken.exp) {
      return null;
    }

    const { aud, grantId, accountId, clientId } = accessToken;

    if (aud !== this.config.resource) {
      return null;
    }

    // a revoked client reads as missing; userForGrant checks the grant row
    const client = await this.provider.Client.find(clientId);
    const eligible =
      client && (await this.accounts.userForGrant(accountId, grantId));

    if (!eligible) {
      return null;
    }

    return {
      session: this.accounts.session(eligible, {
        grantId,
        expiresAt: new Date(accessToken.exp * 1000),
        clientName: client.metadata().client_name ?? clientId,
      }),
      scopes: splitScope(accessToken.scope),
      clientId,
      expiresAt: accessToken.exp,
    };
  }

  /**
   * The requested scopes this instance grants. mcp:read is always one of
   * them: `withReadScope` adds it to every authorization request.
   */
  private grantable(requested: string[]) {
    const allowed = mcpScopes(this.config);

    return requested.filter(scope => allowed.includes(scope));
  }

  private details(req: Req, res: ServerResponse) {
    this.trustHostUrl(req);

    return this.provider.interactionDetails(req, res);
  }

  /** The provider builds its URLs and cookie flags from HOST_URL alone. */
  private trustHostUrl(req: Req) {
    const host = new URL(this.config.hostURL);

    req.headers['x-forwarded-proto'] = host.protocol.slice(0, -1);
    req.headers['x-forwarded-host'] = host.host;
  }
}

function redirect(res: ServerResponse, location: string) {
  res.statusCode = 303;
  res.setHeader('location', location);
  res.end();
}
