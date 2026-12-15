import { Global, Module } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AuditLogModule } from '@wepublish/audit-log/api';
import { AuthenticationModule } from '@wepublish/authentication/api';
import { PrismaModule } from '@wepublish/nest-modules';
import { McpAccountService } from './accounts/mcp-account.service';
import { McpConfig, readMcpConfig } from './mcp.config';
import { EditorHandoffLoginProvider } from './oauth/editor-handoff.login-provider';
import { McpArtifactCleanup } from './oauth/mcp-artifact-cleanup';
import { McpOAuthController } from './oauth/mcp-oauth.controller';
import { MCP_CONFIG, McpOAuthService } from './oauth/mcp-oauth.service';
import { McpRateLimiter } from './rate-limit/mcp-rate-limiter';
import { McpController } from './server/mcp.controller';
import { McpServerService } from './server/mcp-server.service';

/**
 * /mcp, its OAuth server and the well-known documents. Imported only with
 * MCP_ENABLED=true; global so the editor's resolvers (McpClientModule, always
 * loaded) can reach McpOAuthService when it is there.
 */
@Global()
@Module({
  imports: [PrismaModule, AuthenticationModule, AuditLogModule],
  controllers: [McpOAuthController, McpController],
  providers: [
    { provide: MCP_CONFIG, useFactory: () => readMcpConfig(process.env) },
    McpAccountService,
    {
      provide: EditorHandoffLoginProvider,
      inject: [PrismaClient, MCP_CONFIG],
      useFactory: (prisma: PrismaClient, config: McpConfig) =>
        new EditorHandoffLoginProvider(prisma, {
          editorUrl: config.editorURL,
          issuer: config.issuer,
        }),
    },
    McpOAuthService,
    McpServerService,
    McpRateLimiter,
    McpArtifactCleanup,
  ],
  exports: [McpOAuthService, MCP_CONFIG],
})
export class McpModule {}
