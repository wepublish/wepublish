import { Global, Module } from '@nestjs/common';
import { McpLoadResolver } from './mcp-load.resolver';
import { McpLoadService } from './mcp-load.service';

@Global()
@Module({
  providers: [McpLoadService, McpLoadResolver],
  exports: [McpLoadService],
})
export class McpLoadModule {}
