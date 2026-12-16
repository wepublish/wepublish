import {
  BadRequestException,
  Inject,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
  assertNotImpersonating,
  CurrentUser,
  UserSession,
} from '@wepublish/authentication/api';
import { McpAccess } from '@prisma/client';
import { CanLoginEditor, CanManageMcpClients } from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';
import { McpConfig, mcpScopes } from '../mcp.config';
import { MCP_CONFIG, McpOAuthService } from '../oauth/mcp-oauth.service';
import {
  CreatedMcpClient,
  McpAuthorizationApproval,
  McpAuthorizationRequest,
  McpClient,
  McpServerInfo,
} from './mcp-client.model';
import {
  InvalidRedirectUriError,
  McpClientService,
} from './mcp-client.service';

/**
 * Always loaded, so the editor's schema does not depend on MCP_DISABLED; the
 * OAuth parts are there only when McpModule is.
 */
@Resolver(() => McpClient)
export class McpClientResolver {
  constructor(
    private clients: McpClientService,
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
    @CurrentUser() session: UserSession
  ) {
    assertNotImpersonating(session);

    try {
      const { client, secret } = await this.clients.create(
        { name, redirectUri, maxAccess },
        session.user.id
      );

      return { client, clientSecret: secret };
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
  revokeMcpClient(@Args('id') id: string, @CurrentUser() session: UserSession) {
    assertNotImpersonating(session);

    return this.clients.revoke(id);
  }

  @Permissions(CanManageMcpClients)
  @Query(() => McpServerInfo)
  mcpServerInfo(): McpServerInfo {
    if (!this.oauth || !this.config) {
      return { enabled: false, writeEnabled: false, scopes: [] };
    }

    return {
      enabled: true,
      writeEnabled: this.config.writeEnabled,
      mcpUrl: this.config.resource,
      issuer: this.config.issuer,
      scopes: mcpScopes(this.config),
    };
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
    description: `Allows the client of this connection request to act as the signed-in user, with those of the requested scopes the user chose.`,
  })
  async approveMcpAuthorization(
    @Args('id') id: string,
    @Args('scopes', { type: () => [String] }) scopes: string[],
    @CurrentUser() session: UserSession
  ) {
    if (!this.oauth) {
      throw new NotFoundException('MCP is not switched on for this instance.');
    }

    return { redirectUrl: await this.oauth.approve(id, session, scopes) };
  }
}
