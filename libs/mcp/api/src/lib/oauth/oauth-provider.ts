import { Logger } from '@nestjs/common';
import { McpClient, PrismaClient } from '@prisma/client';
import { generateKeyPairSync } from 'node:crypto';
import { errors, Provider, type ClientMetadata } from 'oidc-provider';
import { McpAccountService } from '../accounts/mcp-account.service';
import {
  isLoopbackHttp,
  verifyClientSecret,
} from '../clients/mcp-client.service';
import { McpConfig, mcpScopes } from '../mcp.config';
import { deriveKey } from './derive-key';
import { createOAuthAdapter } from './oauth-adapter';

const INTERACTION_TTL_SECONDS = 600;

const clientMetadata = (row: McpClient): ClientMetadata => ({
  client_id: row.clientId,
  // a hash; compared by the `compareClientSecret` override below
  client_secret: row.secretHash,
  client_name: row.name,
  redirect_uris: [row.redirectUri],
  grant_types: ['authorization_code', 'refresh_token'],
  response_types: ['code'],
  token_endpoint_auth_method: 'client_secret_basic',
  application_type: isLoopbackHttp(row.redirectUri) ? 'native' : 'web',
  // keeps `openid` out: this server issues tokens for /mcp and nothing else
  scope: 'offline_access',
  max_access: row.maxAccess,
  enforce_privacy_mode: row.enforcePrivacyMode,
  paused: !!row.pausedAt,
});

export const startedHereCookie = (hostURL: string, uid: string) =>
  `${hostURL.startsWith('https:') ? '__Host-' : ''}mcp_${uid}`;

/**
 * The OAuth 2.1 authorization server of /mcp, with only what that needs:
 * authorization code + PKCE (S256, required), refresh tokens rotated on
 * every use, revocation, and resource indicators bound to /mcp. No implicit,
 * password, client-credentials, device, dynamic registration, CIMD,
 * userinfo, introspection or logout.
 */
export function createOAuthProvider({
  config,
  prisma,
  accounts,
}: {
  config: McpConfig;
  prisma: PrismaClient;
  accounts: McpAccountService;
}) {
  const scope = mcpScopes(config).join(' ');

  const provider = new Provider(config.issuer, {
    adapter: createOAuthAdapter(prisma, clientMetadata),
    // Nothing is signed with it (opaque tokens, no ID tokens), but the
    // provider wants a key, so each process makes its own.
    jwks: {
      keys: [
        generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({
          format: 'jwk',
        }),
      ],
    },
    clientDefaults: { id_token_signed_response_alg: 'ES256' },
    cookies: { keys: [deriveKey('oauth-cookies').toString('base64url')] },
    responseTypes: ['code'],
    scopes: ['offline_access'],
    clientAuthMethods: ['client_secret_basic', 'client_secret_post'],
    extraClientMetadata: {
      properties: ['max_access', 'enforce_privacy_mode', 'paused'],
    },
    pkce: { required: () => true },
    rotateRefreshToken: true,
    revokeGrantPolicy: () => true,
    issueRefreshToken: async (_ctx, client) =>
      client.grantTypeAllowed('refresh_token'),
    expiresWithSession: async () => false,
    loadExistingGrant: async ctx => {
      const grantId = ctx.oidc.result?.consent?.grantId;

      return grantId ? ctx.oidc.provider.Grant.find(grantId) : undefined;
    },
    allowOmittingSingleRegisteredRedirectUri: false,
    // plain text: nothing from the request can turn into markup
    renderError: async (ctx, out) => {
      ctx.type = 'text/plain; charset=utf-8';
      ctx.body = `${out['error']}: ${out['error_description'] ?? ''}`;
    },
    clientBasedCORS: () => false,
    ttl: {
      AccessToken: config.accessTokenTtlSeconds,
      AuthorizationCode: 60,
      // absolute: after it the user signs in again, refreshing or not
      Grant: config.refreshTokenTtlSeconds,
      RefreshToken: config.refreshTokenTtlSeconds,
      Interaction: INTERACTION_TTL_SECONDS,
      Session: 600,
    },
    interactions: {
      url: async (ctx, interaction) => {
        ctx.cookies.set(
          startedHereCookie(config.hostURL, interaction.uid),
          '1',
          {
            httpOnly: true,
            maxAge: INTERACTION_TTL_SECONDS * 1000,
            path: '/',
            sameSite: 'lax',
            secure: config.hostURL.startsWith('https:'),
            signed: false,
          }
        );

        return `/oauth/interaction/${interaction.uid}`;
      },
    },
    // Called for every code and refresh token: the user must still be
    // allowed in, with the credentials the grant was given with.
    findAccount: async (_ctx, sub, token) => {
      const eligible =
        token?.grantId ?
          await accounts.userForGrant(sub, token.grantId)
        : await accounts.eligibleUser(sub);

      return eligible ?
          { accountId: sub, claims: async () => ({ sub }) }
        : undefined;
    },
    features: {
      devInteractions: { enabled: false },
      dPoP: { enabled: false },
      userinfo: { enabled: false },
      rpInitiatedLogout: { enabled: false },
      pushedAuthorizationRequests: { enabled: false },
      introspection: { enabled: false },
      registration: { enabled: false },
      clientCredentials: { enabled: false },
      deviceFlow: { enabled: false },
      revocation: {
        enabled: true,
        // a client revokes its own tokens, no one else's
        allowedPolicy: async (_ctx, client, token) => {
          if (token.clientId !== client.clientId) {
            throw new errors.InvalidRequest(
              'client is not authorized to revoke the presented token'
            );
          }

          return true;
        },
      },
      resourceIndicators: {
        enabled: true,
        defaultResource: async () => config.resource,
        useGrantedResource: async () => true,
        getResourceServerInfo: async (_ctx, resource) => {
          if (resource !== config.resource) {
            throw new errors.InvalidTarget();
          }

          return {
            scope,
            audience: config.resource,
            accessTokenFormat: 'opaque',
            accessTokenTTL: config.accessTokenTtlSeconds,
          };
        },
      },
    },
  });

  provider.on('server_error', (ctx, error) =>
    new Logger('McpOAuth').error(
      `${ctx.oidc?.route ?? 'request'} failed: ${error.name}`
    )
  );

  // The controller sets X-Forwarded-* from HOST_URL, never from the client.
  provider.proxy = true;

  provider.Client.prototype.compareClientSecret = function (actual: string) {
    return verifyClientSecret(this.clientSecret ?? '', actual);
  };

  // Advertise the scopes clients may ask for, not the provider's OIDC ones.
  provider.use(async (ctx, next) => {
    await next();

    if (ctx['oidc']?.route === 'discovery' && ctx.body) {
      (ctx.body as Record<string, unknown>)['scopes_supported'] =
        mcpScopes(config);
    }
  });

  return provider;
}
