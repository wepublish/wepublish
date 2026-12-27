import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuditLogAction,
  McpAccess,
  PrismaClient,
  SessionOrigin,
} from '@prisma/client';
import { AuditLogService, describeActor } from '@wepublish/audit-log/api';
import {
  MCP_CLIENT_PAUSED,
  MCP_SIGN_IN_AGAIN,
  MCP_TWO_FACTOR_MISSING,
} from '@wepublish/permissions';
import {
  assertNotImpersonating,
  AuthSession,
  AuthSessionType,
  UserSession,
} from '@wepublish/authentication/api';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Client, Provider } from 'oidc-provider';
import {
  hasTwoFactor,
  McpAccountService,
} from '../accounts/mcp-account.service';
import { accessOf, McpConfig, mcpScopes } from '../mcp.config';
import { EditorHandoffLoginProvider } from './editor-handoff.login-provider';
import { sha256 } from './oauth-adapter';
import { createOAuthProvider, startedHereCookie } from './oauth-provider';

export const MCP_CONFIG = Symbol('MCP_CONFIG');

type Req = IncomingMessage & { originalUrl?: string };

export type VerifiedToken = {
  session: UserSession;
  scopes: string[];
  personalData: boolean;
  clientId: string;
  /** Seconds since the epoch. */
  expiresAt: number;
  paused: boolean;
};

type AuthorizationRequest = {
  clientName: string;
  redirectHost: string;
  scopes: string[];
  enforcePrivacyMode: boolean;
  abortUrl: string;
  paused: boolean;
};

const splitScope = (scope: unknown) =>
  typeof scope === 'string' ? scope.split(' ').filter(Boolean) : [];

class InteractionFromElsewhereError extends Error {
  override name = 'InteractionFromElsewhereError';
}

export class McpClientPausedError extends Error {
  override name = 'McpClientPausedError';
}

export const pausedBy = ({ websiteURL, hostURL }: McpConfig) =>
  `An administrator of ${new URL(websiteURL ?? hostURL).host} has paused this application.`;

const cookiesOf = (header = '') =>
  header
    .split(';')
    .map(pair => pair.trim())
    .filter(Boolean)
    .map(pair => {
      const [name] = pair.split('=', 1);

      return [name, pair.slice(name.length + 1)];
    });

const maxAccessOf = (client: Client) =>
  client.metadata()['max_access'] as McpAccess;

const enforcesPrivacyMode = (client: Client) =>
  client.metadata()['enforce_privacy_mode'] !== false;

const isPaused = (client: Client) => client.metadata()['paused'] === true;

const SIGN_IN_MAX_AGE_MS = 10 * 60_000;

export const assertSignedInRecently = (session: {
  createdAt?: Date;
  authenticatedAt?: Date | null;
  origin?: SessionOrigin;
}) => {
  const signedInAt = session.authenticatedAt ?? session.createdAt;

  if (
    session.origin === SessionOrigin.preview ||
    session.origin === SessionOrigin.impersonation ||
    !signedInAt ||
    Date.now() - new Date(signedInAt).getTime() > SIGN_IN_MAX_AGE_MS
  ) {
    throw new ForbiddenException(MCP_SIGN_IN_AGAIN);
  }
};

@Injectable()
export class McpOAuthService {
  readonly provider: Provider;
  private callback: ReturnType<Provider['callback']>;

  constructor(
    @Inject(MCP_CONFIG) private config: McpConfig,
    private prisma: PrismaClient,
    private accounts: McpAccountService,
    private login: EditorHandoffLoginProvider,
    private audit: AuditLogService
  ) {
    this.provider = createOAuthProvider({ config, prisma, accounts });
    this.callback = this.provider.callback();
  }

  /** Hands a request to the provider as if it were mounted at /oauth. */
  handle(req: Req, res: ServerResponse, path: string) {
    const url = this.withLowerLevels(path);

    this.trustHostUrl(req);
    this.forgetBrowserSession(req);
    req.originalUrl = `/oauth${url}`;
    req.url = url;

    return this.callback(req, res);
  }

  /** The provider asks us to sign the user in: send them to the editor. */
  async startInteraction(req: Req, res: ServerResponse) {
    const { uid, params } = await this.details(req, res);
    const client = await this.provider.Client.find(String(params['client_id']));

    if (client && isPaused(client)) {
      throw this.cannotConnect();
    }

    redirect(res, this.login.start(uid));
  }

  /** The browser is back from the editor with the handoff code. */
  async completeInteraction(
    req: Req,
    res: ServerResponse,
    uid: string,
    query: Record<string, unknown>
  ) {
    const result = await this.login.complete(uid, query);
    const details = await this.details(req, res);

    if (details.uid !== uid || !this.startedHere(req, uid)) {
      throw new InteractionFromElsewhereError();
    }

    const clientId = String(details.params['client_id']);
    const eligible =
      result && (await this.accounts.eligibleUser(result.userId));
    const client = await this.provider.Client.find(clientId);

    if (client && isPaused(client)) {
      throw this.cannotConnect();
    }

    if (!result || !eligible || !client) {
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

    const owner = { accountId: result.userId, clientId };

    const grant = new this.provider.Grant(owner);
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
    const idHash = sha256(grantId);

    await this.prisma.mcpOAuthArtifact.update({
      where: { model_idHash: { model: 'Grant', idHash } },
      data: {
        stamp: eligible.stamp,
        privacyMode: enforcesPrivacyMode(client) || result.privacyMode,
      },
    });
    await this.prisma.mcpOAuthArtifact.deleteMany({
      where: { ...owner, idHash: { not: idHash } },
    });

    void this.audit.record({
      ...describeActor(
        this.accounts.session(eligible, {
          grantId,
          expiresAt: new Date(),
          clientName: await this.clientName(owner.clientId),
        })
      ),
      mutation: `mcp:connect:${accessOf(granted)}`,
      action: AuditLogAction.create,
      entity: 'McpConnection',
      recordId: owner.clientId,
      success: true,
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
      redirectHost: new URL(String(interaction.params['redirect_uri'])).host,
      scopes: this.grantable(
        splitScope(interaction.params['scope']),
        maxAccessOf(client)
      ),
      enforcePrivacyMode: enforcesPrivacyMode(client),
      abortUrl: `${this.config.issuer}/interaction/${encodeURIComponent(uid)}/abort`,
      paused: isPaused(client),
    };
  }

  /** The user allowed the connection in the editor; returns where the browser goes next. */
  async approve(
    uid: string,
    session: AuthSession | null | undefined,
    scopes: string[],
    privacyMode = true
  ) {
    assertNotImpersonating(session);

    if (session?.type !== AuthSessionType.User || session.restricted) {
      throw new ForbiddenException(
        'Sign in with your own account to allow a connection.'
      );
    }

    assertSignedInRecently(session);

    const request = await this.authorizationRequest(uid);

    if (!request) {
      throw new NotFoundException(
        'This connection request has expired. Start again from the client.'
      );
    }

    if (request.paused) {
      throw new ForbiddenException(MCP_CLIENT_PAUSED);
    }

    const eligible = await this.accounts.eligibleUser(session.user.id);

    if (!eligible) {
      throw new ForbiddenException(
        'Only users who may sign in to the editor can connect.'
      );
    }

    if (!hasTwoFactor(eligible.user)) {
      throw new ForbiddenException(MCP_TWO_FACTOR_MISSING);
    }

    const access = accessOf(scopes);

    if (!access) {
      throw new BadRequestException('Choose what the client may do.');
    }

    const chosen = mcpScopes(this.config, access);

    return this.login.handoff(
      uid,
      session.user.id,
      request.scopes.filter(scope => chosen.includes(scope)),
      request.enforcePrivacyMode || privacyMode
    );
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

    const accessToken = await this.provider.AccessToken.find(token);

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
      scopes: this.grantable(
        splitScope(accessToken.scope),
        maxAccessOf(client)
      ),
      personalData: !enforcesPrivacyMode(client) && !eligible.privacyMode,
      clientId,
      expiresAt: accessToken.exp,
      paused: isPaused(client),
    };
  }

  private cannotConnect() {
    return new McpClientPausedError(
      `${pausedBy(this.config)} It can connect again once they resume it.`
    );
  }

  /** The scopes up to the requested level that this instance grants; mcp:read if it names none. */
  private grantable(requested: string[], maxAccess?: McpAccess) {
    const allowed = mcpScopes(this.config, maxAccess);

    return mcpScopes(this.config, accessOf(requested) ?? McpAccess.read).filter(
      scope => allowed.includes(scope)
    );
  }

  private withLowerLevels(path: string) {
    const [route] = path.split('?', 1);
    const params = new URLSearchParams(path.slice(route.length));

    if (route !== '/auth' || params.getAll('scope').length > 1) {
      return path;
    }

    const asked = splitScope(params.get('scope'));
    const scopes = new Set([...this.grantable(asked), ...asked]);
    params.set('scope', [...scopes].join(' '));

    return `${route}?${params}`;
  }

  private async clientName(clientId: string) {
    const client = await this.provider.Client.find(clientId);

    return client?.metadata().client_name ?? clientId;
  }

  private startedHere({ headers }: Req, uid: string) {
    const name = startedHereCookie(this.config.hostURL, uid);

    return cookiesOf(headers.cookie).some(([cookie]) => cookie === name);
  }

  private forgetBrowserSession({ headers }: Req) {
    headers.cookie = cookiesOf(headers.cookie)
      .filter(([name]) => !name.startsWith('_session'))
      .map(pair => pair.join('='))
      .join('; ');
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
