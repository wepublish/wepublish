import { Inject, Injectable, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { GraphQLSchemaHost } from '@nestjs/graphql';
import {
  type AuthInfo,
  type CallToolResult,
  createMcpHandler,
  fromJsonSchema,
  McpServer,
} from '@modelcontextprotocol/server';
import { AuditLogAction } from '@prisma/client';
import { AuditLogService, describeActor } from '@wepublish/audit-log/api';
import { GraphqlExecutor } from '../graphql/graphql-executor';
import { OperationRefused } from '../graphql/operation-guard';
import { McpConfig } from '../mcp.config';
import { MCP_CONFIG, VerifiedToken } from '../oauth/mcp-oauth.service';

const text = (value: string, isError = false): CallToolResult => ({
  content: [{ type: 'text', text: value }],
  ...(isError && { isError: true }),
});

const operationInput = fromJsonSchema<{
  query: string;
  variables?: Record<string, unknown>;
}>({
  type: 'object',
  properties: {
    query: {
      type: 'string',
      description: 'One GraphQL operation (no fragments-only documents).',
      maxLength: 20_000,
    },
    variables: { type: 'object', description: 'Its variables, if any.' },
  },
  required: ['query'],
  additionalProperties: false,
});

const schemaInput = fromJsonSchema<{ types?: string[] }>({
  type: 'object',
  properties: {
    types: {
      type: 'array',
      items: { type: 'string' },
      maxItems: 20,
      description:
        'Type names to describe. Leave out for the list of root fields.',
    },
  },
  additionalProperties: false,
});

/**
 * The MCP server behind /mcp: stateless, one McpServer per request, so any
 * replica can answer any request. Tool arguments and results are never
 * logged and never reach Sentry: every error is caught here.
 */
@Injectable()
export class McpServerService {
  readonly handler = createMcpHandler(({ authInfo }) =>
    this.createServer(authInfo)
  );
  private executor?: GraphqlExecutor;
  private logger = new Logger('McpServer');

  constructor(
    @Inject(MCP_CONFIG) private config: McpConfig,
    private moduleRef: ModuleRef,
    private audit: AuditLogService
  ) {}

  private graphql() {
    this.executor ??= new GraphqlExecutor(
      this.moduleRef.get(GraphQLSchemaHost, { strict: false }).schema,
      this.config
    );

    return this.executor;
  }

  private createServer(authInfo: AuthInfo | undefined) {
    const caller = authInfo?.extra?.['caller'] as VerifiedToken | undefined;
    const server = new McpServer(
      { name: 'wepublish', version: '1.0.0' },
      {
        instructions:
          'GraphQL access to this We.Publish instance, with the rights of the signed-in user. ' +
          'Call get_schema first, then graphql_query.',
      }
    );

    server.registerTool(
      'get_schema',
      {
        title: 'Describe the GraphQL schema',
        description:
          'Without arguments: the query fields of this We.Publish instance' +
          (this.config.writeEnabled ? ' and its mutations' : '') +
          '. With `types`: the fields of those types.',
        inputSchema: schemaInput,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async ({ types }) =>
        this.guard('get_schema', async () =>
          text(
            this.graphql().describe(types ?? [], this.require(caller).scopes)
          )
        )
    );

    server.registerTool(
      'graphql_query',
      {
        title: 'Run a GraphQL query',
        description:
          'Runs exactly one GraphQL query as the signed-in user. Lists take `take` and `skip`.',
        inputSchema: operationInput,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async ({ query, variables }) =>
        this.guard('graphql_query', async () =>
          text(
            await this.graphql().run({
              kind: 'query',
              source: query,
              variables: variables ?? {},
              session: this.require(caller).session,
              scopes: this.require(caller).scopes,
            })
          )
        )
    );

    if (this.config.writeEnabled) {
      server.registerTool(
        'graphql_mutate',
        {
          title: 'Run a GraphQL mutation',
          description:
            'Runs exactly one GraphQL mutation as the signed-in user. Changes data on the live site.',
          inputSchema: operationInput,
          annotations: {
            readOnlyHint: false,
            destructiveHint: true,
            openWorldHint: false,
          },
        },
        async ({ query, variables }) =>
          this.guard('graphql_mutate', async () => {
            const { session, scopes } = this.require(caller);

            return text(
              await this.graphql().run({
                kind: 'mutation',
                source: query,
                variables: variables ?? {},
                session,
                scopes,
                onMutation: ({ operationName, success }) =>
                  void this.audit.record({
                    mutation: `mcp:${operationName ?? 'anonymous'}`,
                    action: AuditLogAction.other,
                    entity: 'mcp',
                    ...describeActor(session),
                    success,
                  }),
              })
            );
          })
      );
    }

    return server;
  }

  private require(caller: VerifiedToken | undefined) {
    if (!caller) {
      throw new OperationRefused('Not signed in.');
    }

    return caller;
  }

  private async guard(tool: string, work: () => Promise<CallToolResult>) {
    try {
      return await work();
    } catch (error) {
      if (error instanceof OperationRefused) {
        return text(error.message, true);
      }

      // the name only: a message may quote the arguments
      this.logger.error(`${tool} failed: ${(error as Error)?.name}`);

      return text('The tool failed. Try again or ask for less.', true);
    }
  }
}
