import { Module } from '@nestjs/common';
import { PrismaModule } from '@wepublish/nest-modules';
import { McpClientResolver } from './mcp-client.resolver';
import { McpClientService } from './mcp-client.service';

/** The editor's side of /mcp. Loaded whatever MCP_DISABLED says, so the schema stays the same. */
@Module({
  imports: [PrismaModule],
  providers: [McpClientService, McpClientResolver],
})
export class McpClientModule {}
