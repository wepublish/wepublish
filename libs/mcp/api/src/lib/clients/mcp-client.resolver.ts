import {
  BadRequestException,
  Inject,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
  actorOf,
  assertNotImpersonating,
  AuthSession,
  AuthSessionType,
  CurrentUser,
  UserSession,
} from '@wepublish/authentication/api';
import { AuditLogAction, McpAccess } from '@prisma/client';
import { AuditLogged } from '@wepublish/audit-log/api';
import { CanLoginEditor, CanManageMcpClients } from '@wepublish/permissions';
import {
  hasPermission,
  Permissions,
  permissionsOf,
} from '@wepublish/permissions/api';
import { McpConfig, mcpDisabledBy, mcpScopes } from '../mcp.config';
import { MCP_CONFIG, McpOAuthService } from '../oauth/mcp-oauth.service';
import {
  CreatedMcpClient,
  McpAuthorizationApproval,
  McpAuthorizationRequest,
  McpClient,
  McpConnection,
  McpServerInfo,
} from './mcp-client.model';
import {
  InvalidRedirectUriError,
  McpClientService,
} from './mcp-client.service';
import { McpConnectionService } from './mcp-connection.service';

const personOf = (session: AuthSession) =>
  session.type === AuthSessionType.User ? session.user.id : undefined;

/**
 * Always loaded, so the editor's schema does not depend on MCP_DISABLED; the
 * OAuth parts are there only when McpModule is.
 */
@Resolver(() => McpClient)
export class McpClientResolver {
  constructor(
    private clients: McpClientService,
    private connections: McpConnectionService,
    @Optional() private oauth?: McpOAuthService,
    @Optional() @Inject(MCP_CONFIG) private config?: McpConfig
  ) {}

  @Permissions(CanManageMcpClients)
  @Query(() => [McpClient], { description: `All MCP clients, newest first.` })
  mcpClients() {
    return this.clients.list();
  }

  @Permissions(CanManageMcpClients)
  @Mutation(() => CreatedMcpClient, {
    description: `Creates an MCP client. Its secret is returned once and cannot be retrieved again.`,
  })
  async createMcpClient(
    @Args('name') name: string,
    @Args('redirectUri') redirectUri: string,
    @Args('maxAccess', { type: () => McpAccess }) maxAccess: McpAccess,
    @Args('enforcePrivacyMode', { type: () => Boolean, defaultValue: true })
    enforcePrivacyMode: boolean,
    @CurrentUser() session: AuthSession
  ) {
    assertNotImpersonating(session);

    if (!name.trim()) {
      throw new BadRequestException('Give the client a name.');
    }

    try {
      const { client, secret } = await this.clients.create(
        { name, redirectUri, maxAccess, enforcePrivacyMode },
        actorOf(session).userId
      );

      return { id: client.id, client, clientSecret: secret };
    } catch (error) {
      if (error instanceof InvalidRedirectUriError) {
        throw new BadRequestException(error.message);
      }

      throw error;
    }
  }

  @Permissions(CanManageMcpClients)
  @Mutation(() => McpClient, {
    description: `Revokes an MCP client; all its connections end at once.`,
  })
  revokeMcpClient(@Args('id') id: string, @CurrentUser() session: AuthSession) {
    assertNotImpersonating(session);

    return this.clients.revoke(id);
  }

  @Permissions(CanManageMcpClients)
  @Mutation(() => McpClient, {
    description: `Switches whether an MCP client enforces the privacy mode. Switching it on counts at once for running connections; after switching it off they keep the privacy mode until the person connects again and switches it off.`,
  })
  updateMcpClient(
    @Args('id') id: string,
    @Args('enforcePrivacyMode') enforcePrivacyMode: boolean,
    @CurrentUser() session: AuthSession
  ) {
    assertNotImpersonating(session);

    return this.clients.update(id, { enforcePrivacyMode });
  }

  @Permissions(CanManageMcpClients)
  @Query(() => McpServerInfo)
  mcpServerInfo(): McpServerInfo {
    if (!this.oauth || !this.config) {
      return {
        enabled: false,
        disabledBy: mcpDisabledBy(process.env),
        writeEnabled: false,
        scopes: [],
      };
    }

    return {
      enabled: true,
      writeEnabled: this.config.writeEnabled,
      mcpUrl: this.config.resource,
      issuer: this.config.issuer,
      scopes: mcpScopes(this.config),
    };
  }

  @Permissions(CanManageMcpClients)
  @Query(() => [McpConnection], {
    description: `The running connections of everyone, newest first.`,
  })
  async mcpConnections() {
    return this.connections.list();
  }

  @Permissions(CanLoginEditor)
  @Query(() => [McpConnection], {
    description: `The running connections of the signed-in user, newest first.`,
  })
  async myMcpConnections(@CurrentUser() session: AuthSession) {
    const person = personOf(session);

    return person ? this.connections.list(person) : [];
  }

  @AuditLogged({ entity: 'McpConnection', action: AuditLogAction.delete })
  @Permissions(CanLoginEditor)
  @Mutation(() => Boolean, {
    description: `Ends a connection at once: one's own, or anyone's with the permission to manage MCP clients. Fails if there is none to end.`,
  })
  async endMcpConnection(
    @Args('id') id: string,
    @CurrentUser() session: AuthSession
  ) {
    assertNotImpersonating(session);

    const any = hasPermission(CanManageMcpClients, permissionsOf(session));
    const person = personOf(session);
    const ended =
      any ? await this.connections.end(id, undefined)
      : person ? await this.connections.end(id, person)
      : false;

    if (!ended) {
      throw new NotFoundException(`MCP connection with id ${id} not found`);
    }

    return true;
  }

  @Permissions(CanLoginEditor)
  @Query(() => McpAuthorizationRequest, {
    nullable: true,
    description: `The connection request the consent page shows; null once it expired.`,
  })
  async mcpAuthorizationRequest(@Args('id') id: string) {
    return (await this.oauth?.authorizationRequest(id)) ?? null;
  }

  @Permissions(CanLoginEditor)
  @Mutation(() => McpAuthorizationApproval, {
    description: `Allows the client of this connection request to act as the signed-in user, with those of the requested scopes the user chose. With privacyMode the connection gets no personal data, whether the client enforces it or not.`,
  })
  async approveMcpAuthorization(
    @Args('id') id: string,
    @Args('scopes', { type: () => [String] }) scopes: string[],
    @Args('privacyMode', { type: () => Boolean, defaultValue: true })
    privacyMode: boolean,
    @CurrentUser() session: UserSession
  ) {
    if (!this.oauth) {
      throw new NotFoundException('MCP is not switched on for this instance.');
    }

    return {
      redirectUrl: await this.oauth.approve(id, session, scopes, privacyMode),
    };
  }
}
