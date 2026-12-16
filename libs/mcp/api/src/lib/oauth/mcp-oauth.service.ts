import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { McpAccess, PrismaClient } from '@prisma/client';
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
    this.trustHostUrl(req);
    req.originalUrl = `/oauth${path}`;
    req.url = path;

    return this.callback(req, res);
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
    const granted = this.grantable(result.scopes);
    const rejected = this.grantable(splitScope(details.params['scope'])).filter(
      scope => !granted.includes(scope)
    );

    grant.addResourceScope(this.config.resource, granted.join(' '));

    if (rejected.length) {
      grant.rejectResourceScope(this.config.resource, rejected.join(' '));
    }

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

    const row =
      client &&
      (await this.prisma.mcpClient.findUnique({
        where: { clientId: client.clientId },
      }));

    if (!interaction || !client || !row) {
      return null;
    }

    return {
      clientName: client.metadata().client_name ?? client.clientId,
      instance: new URL(this.config.hostURL).host,
      scopes: this.grantable(
        splitScope(interaction.params['scope']),
        row.maxAccess
      ),
      abortUrl: `${this.config.issuer}/interaction/${encodeURIComponent(uid)}/abort`,
    };
  }

  /** The user allowed the connection in the editor; returns where the browser goes next. */
  async approve(
    uid: string,
    session: AuthSession | null | undefined,
    scopes: string[]
  ) {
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

    const granted = request.scopes.filter(scope => scopes.includes(scope));

    if (!granted.length) {
      throw new BadRequestException(
        'Choose at least one of the rights the client asked for.'
      );
    }

    return this.login.handoff(uid, session.user.id, granted);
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

  /** The requested scopes this instance grants; mcp:read if none of them. */
  private grantable(requested: string[], maxAccess?: McpAccess) {
    const allowed = mcpScopes(this.config, maxAccess);
    const scopes = requested.filter(scope => allowed.includes(scope));

    return scopes.length ? scopes : [MCP_READ_SCOPE];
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
