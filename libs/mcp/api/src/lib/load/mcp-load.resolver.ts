import { Args, Int, Query, Resolver } from '@nestjs/graphql';
import { CanManageMcpClients } from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';
import { McpLoad } from './mcp-load.model';
import { McpLoadService } from './mcp-load.service';

const MOST_MINUTES = 60;

@Resolver(() => McpLoad)
export class McpLoadResolver {
  constructor(private load: McpLoadService) {}

  @Permissions(CanManageMcpClients)
  @Query(() => McpLoad, {
    description: `How much each MCP client used /mcp: per minute, for the last hour and for the last day, with calls, errors, refusals and time. Never what was asked or answered.`,
  })
  mcpClientLoad(
    @Args('minutes', {
      type: () => Int,
      defaultValue: MOST_MINUTES,
      description: `How many of the last minutes to list one by one, 1 to 60.`,
    })
    minutes: number
  ) {
    return this.load.read(
      Math.min(Math.max(Math.trunc(minutes), 1), MOST_MINUTES)
    );
  }
}
