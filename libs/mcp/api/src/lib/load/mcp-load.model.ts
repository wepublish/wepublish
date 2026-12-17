import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

@ObjectType({
  description: `What one MCP client did in a span of time. Counts only: what was asked or answered is never stored.`,
})
export class McpLoadCount {
  @Field(() => Int, {
    description: `Tool calls that ran, the failed ones included.`,
  })
  calls!: number;

  @Field(() => Int, {
    description: `Tool calls that ended with an error, e.g. a refused or failed query.`,
  })
  errors!: number;

  @Field(() => Int, {
    description: `Requests and tool calls turned away to protect the website: too many per minute (per person, per client or for all of one replica), too much running at once, or too many lookups in one call. Not part of calls.`,
  })
  refused!: number;

  @Field(() => Float, {
    description: `How long the tool calls took together, in milliseconds.`,
  })
  durationMs!: number;
}

@ObjectType({
  description: `What one MCP client did in one minute.`,
})
export class McpLoadMinute extends McpLoadCount {
  @Field(() => Date, { description: `When the minute started.` })
  start!: Date;
}

@ObjectType({
  description: `How much one MCP client used /mcp.`,
})
export class McpClientLoad {
  @Field(() => String, {
    description: `The OAuth client_id, as McpClient.clientId has it.`,
  })
  clientId!: string;

  @Field(() => [McpLoadMinute], {
    description: `One entry per minute, oldest first; the last one is the current minute, which is still running.`,
  })
  minutes!: McpLoadMinute[];

  @Field(() => McpLoadCount, {
    description: `The last 60 minutes together.`,
  })
  lastHour!: McpLoadCount;

  @Field(() => McpLoadCount, {
    description: `The last 24 hours together.`,
  })
  lastDay!: McpLoadCount;

  @Field(() => Date, {
    nullable: true,
    description: `The last request of the client in the last 24 hours, refused ones included.`,
  })
  lastUsedAt?: Date;
}

@ObjectType({
  description: `How much the MCP clients use /mcp, and how full the tool gate of the answering replica is now.`,
})
export class McpLoad {
  @Field(() => [McpClientLoad], {
    description: `Every client with a request in the last 24 hours, the most recently used first.`,
  })
  clients!: McpClientLoad[];

  @Field(() => Int, {
    description: `Tool calls running now on the replica that answered.`,
  })
  running!: number;

  @Field(() => Int, {
    description: `Tool calls waiting for their turn now on the replica that answered; each waits at most 10 seconds.`,
  })
  waiting!: number;

  @Field(() => Int, {
    description: `How many tool calls may run at once on one replica (MCP_MAX_RUNNING_TOOLS); 0 where /mcp is switched off.`,
  })
  capacity!: number;

  @Field(() => Boolean, {
    description: `True when the counts include every replica, shared through Dragonfly; other replicas then show up about 10 seconds late. False when they come from the replica that answered only.`,
  })
  sharedAcrossReplicas!: boolean;
}
