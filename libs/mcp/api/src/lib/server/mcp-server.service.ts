import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { GraphQLSchemaHost } from '@nestjs/graphql';
import {
  type AuthInfo,
  type CallToolResult,
  createMcpHandler,
  fromJsonSchema,
  McpServer,
  type ToolAnnotations,
} from '@modelcontextprotocol/server';
import { AuditLogAction } from '@prisma/client';
import { AuditLogService, describeActor } from '@wepublish/audit-log/api';
import {
  Answer,
  GraphqlExecutor,
  OperationRequest,
} from '../graphql/graphql-executor';
import { SchemaQuestion } from '../graphql/describe-schema';
import { fitAnswer } from '../graphql/fit-answer';
import { OperationRefused } from '../graphql/operation-guard';
import { MCP_DANGEROUS_SCOPE, MCP_WRITE_SCOPE, McpConfig } from '../mcp.config';
import { MCP_CONFIG, VerifiedToken } from '../oauth/mcp-oauth.service';
import { ContentTool } from '../tools/content-tool';
import { fetchContent } from '../tools/fetch';
import { saveDraft } from '../tools/save-draft';
import { search } from '../tools/search';
import { statistics } from '../tools/statistics';
import { personContext, toolContext } from '../tools/tool-context';
import { tolerantInput } from '../tools/tolerant-input';
import {
  instructions,
  mutateDescription,
  queryDescription,
  SCHEMA_DESCRIPTION,
} from './instructions';

const text = (
  value: string,
  isError = false,
  structured?: Answer['structured']
): CallToolResult => ({
  content: [{ type: 'text', text: value }],
  ...(isError && { isError: true }),
  ...(structured && { structuredContent: structured }),
});

const READS: ToolAnnotations = { readOnlyHint: true, openWorldHint: false };

const SAVES: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
};

const operationInput = tolerantInput<{
  query: string;
  variables?: Record<string, unknown>;
}>({
  type: 'object',
  properties: {
    query: {
      type: 'string',
      description:
        'One GraphQL operation. Put long or user-written values into `variables`.',
      maxLength: 20_000,
    },
    variables: {
      type: 'object',
      description: 'Its variables as a JSON object, not as a string.',
    },
  },
  required: ['query'],
  additionalProperties: false,
});

const names = (description: string) => ({
  type: 'array' as const,
  items: { type: 'string' as const },
  maxItems: 20,
  description,
});

const schemaInput = tolerantInput<SchemaQuestion>({
  type: 'object',
  properties: {
    search: {
      type: 'string',
      maxLength: 200,
      description:
        'Words to find queries and mutations by, e.g. "unpaid invoices".',
    },
    fields: names('Exact names of queries or mutations, e.g. ["invoices"].'),
    types: names('Exact names of types, e.g. ["ArticleRevision"].'),
  },
  additionalProperties: false,
});

/**
 * The MCP server behind /mcp: stateless, one McpServer per request, so any
 * replica can answer any request. Tool arguments and results are never
 * logged and never reach Sentry: every error is caught here.
 */
@Injectable()
export class McpServerService implements OnModuleDestroy {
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

  async onModuleDestroy() {
    await this.handler.close();
  }

  private graphql() {
    this.executor ??= new GraphqlExecutor(
      this.moduleRef.get(GraphQLSchemaHost, { strict: false }).schema,
      this.config
    );

    return this.executor;
  }

  private createServer(authInfo: AuthInfo | undefined) {
    const caller = authInfo?.extra?.['caller'] as VerifiedToken | undefined;
    const { hostURL, websiteURL, writeEnabled } = this.config;
    const has = (scope: string) =>
      writeEnabled && !!caller?.scopes.includes(scope);
    const mayWrite = has(MCP_WRITE_SCOPE);
    const website = websiteURL ?? hostURL;
    const server = new McpServer(
      {
        name: 'wepublish',
        title: `We.Publish ${new URL(website).host}`,
        version: '1.0.0',
      },
      caller && {
        instructions: instructions({
          ...personContext(this.config, caller),
          website,
          mayWrite,
          dangerous: has(MCP_DANGEROUS_SCOPE),
          personalData: caller.personalData,
        }),
      }
    );

    this.offer(server, search, READS, caller);
    this.offer(server, fetchContent, READS, caller);
    this.offer(server, statistics, READS, caller);

    if (mayWrite) {
      this.offer(server, saveDraft, SAVES, caller);
    }

    server.registerTool(
      'get_schema',
      {
        title: 'Describe the GraphQL schema',
        description: SCHEMA_DESCRIPTION,
        inputSchema: schemaInput,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async question =>
        this.run('get_schema', caller, async ({ scopes, personalData }) => ({
          text: this.graphql().describe(question, scopes, personalData),
          isError: false,
        }))
    );

    server.registerTool(
      'graphql_query',
      {
        title: 'Run a GraphQL query',
        description: queryDescription(this.config),
        inputSchema: operationInput,
        annotations: { readOnlyHint: true, openWorldHint: true },
      },
      async ({ query, variables }) =>
        this.run('graphql_query', caller, ({ session, scopes, personalData }) =>
          this.graphql().run({
            kind: 'query',
            source: query,
            variables: variables ?? {},
            session,
            scopes,
            personalData,
          })
        )
    );

    if (mayWrite) {
      server.registerTool(
        'graphql_mutate',
        {
          title: 'Run a GraphQL mutation',
          description: mutateDescription({
            dangerous: has(MCP_DANGEROUS_SCOPE),
          }),
          inputSchema: operationInput,
          annotations: {
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: true,
          },
        },
        async ({ query, variables }) =>
          this.run(
            'graphql_mutate',
            caller,
            ({ session, scopes, personalData }) =>
              this.graphql().run({
                kind: 'mutation',
                source: query,
                variables: variables ?? {},
                session,
                scopes,
                personalData,
                onMutation: this.recorder(session),
              })
          )
      );
    }

    return server;
  }

  private offer<Input, Output extends object>(
    server: McpServer,
    tool: ContentTool<Input, Output>,
    annotations: ToolAnnotations,
    caller: VerifiedToken | undefined
  ) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tolerantInput<Input>(tool.inputSchema),
        outputSchema: fromJsonSchema<Output>(tool.outputSchema),
        annotations,
      },
      async input =>
        this.run(tool.name, caller, async caller => {
          const output = await tool.run(
            input,
            toolContext({
              executor: this.graphql(),
              config: this.config,
              caller,
              onMutation: this.recorder(caller.session),
            })
          );
          const text = fitAnswer(output, this.config.maxResponseBytes);

          return { text, isError: false, structured: JSON.parse(text) };
        })
    );
  }

  private recorder(
    session: VerifiedToken['session']
  ): OperationRequest['onMutation'] {
    return ({ mutations, success }) =>
      void this.audit.record({
        mutation: `mcp:${mutations.join(', ')}`,
        action: AuditLogAction.other,
        entity: 'mcp',
        ...describeActor(session),
        success,
      });
  }

  private async run(
    tool: string,
    caller: VerifiedToken | undefined,
    work: (caller: VerifiedToken) => Answer | Promise<Answer>
  ) {
    const started = Date.now();
    const log = (outcome: string, answer: string) =>
      this.logger.log(
        `${tool} ${outcome} client=${caller?.clientId} user=${caller?.session.user.id} ms=${Date.now() - started} bytes=${Buffer.byteLength(answer)}`
      );

    try {
      if (!caller) {
        throw new OperationRefused('Not signed in.');
      }

      const answer = await work(caller);
      log(answer.isError ? 'failed' : 'ok', answer.text);

      return text(answer.text, answer.isError, answer.structured);
    } catch (error) {
      if (error instanceof OperationRefused) {
        log('refused', error.message);

        return text(error.message, true);
      }

      // the name only: a message may quote the arguments
      this.logger.error(`${tool} failed: ${(error as Error)?.name}`);

      return text('The tool failed. Try again or ask for less.', true);
    }
  }
}
