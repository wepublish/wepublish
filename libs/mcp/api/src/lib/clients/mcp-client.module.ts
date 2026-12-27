import { Module } from '@nestjs/common';
import { AuditLogModule } from '@wepublish/audit-log/api';
import { PrismaModule } from '@wepublish/nest-modules';
import { McpLoadModule } from '../load/mcp-load.module';
import { McpArtifactCleanup } from '../oauth/mcp-artifact-cleanup';
import { McpClientResolver } from './mcp-client.resolver';
import { McpClientService } from './mcp-client.service';
import { McpConnectionService } from './mcp-connection.service';

/** The editor's side of /mcp. Loaded whatever MCP_DISABLED says, so the schema stays the same. */
@Module({
  imports: [PrismaModule, AuditLogModule, McpLoadModule],
  providers: [
    McpClientService,
    McpConnectionService,
    McpClientResolver,
    McpArtifactCleanup,
  ],
})
export class McpClientModule {}
