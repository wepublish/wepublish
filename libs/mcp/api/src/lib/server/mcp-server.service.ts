import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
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
import { fitToolAnswer } from '../graphql/fit-answer';
import { OperationRefused } from '../graphql/operation-guard';
import { holdMsFor, LoadRefused, readMcpLoadLimits } from '../load/limits';
import { LoadOutcome, McpLoadService } from '../load/mcp-load.service';
import { ToolGate } from '../load/tool-gate';
import { MCP_DANGEROUS_SCOPE, MCP_WRITE_SCOPE, McpConfig } from '../mcp.config';
import {
  MCP_CONFIG,
  pausedBy,
  VerifiedToken,
} from '../oauth/mcp-oauth.service';
import { comments, moderateComments } from '../tools/comments';
import { ContentTool } from '../tools/content-tool';
import { changeDesign, design } from '../tools/design';
import { fetchContent } from '../tools/fetch';
import { publish, unpublish } from '../tools/publish';
import { saveDraft } from '../tools/save-draft';
import { search } from '../tools/search';
import { statistics } from '../tools/statistics';
import { personContext, toolContext } from '../tools/tool-context';
import { tolerantInput } from '../tools/tolerant-input';
import { uploadImage } from '../tools/upload-image';
import {
  instructions,
  mutateDescription,
  queryDescription,
  SCHEMA_DESCRIPTION,
} from './instructions';
import { refuseMailSend } from './mail-sends';
import { refuseBadRichText } from './rich-text';
import { refuseWideChange } from './wide-changes';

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

const LOADS: ToolAnnotations = { ...SAVES, openWorldHint: true };

const GOES_LIVE: ToolAnnotations = { ...SAVES, destructiveHint: true };

const operation = {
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
};

const operationInput = tolerantInput<{
  query: string;
  variables?: Record<string, unknown>;
}>({
  type: 'object',
  properties: operation,
  required: ['query'],
  additionalProperties: false,
});

const confirmedInput = tolerantInput<{
  query: string;
  variables?: Record<string, unknown>;
  confirm?: number;
}>({
  type: 'object',
  properties: {
    ...operation,
    confirm: {
      type: 'integer',
      minimum: 0,
      description:
        'Only when this tool asked for it: the number it gave, once the person said yes to it. It asks before mails or letters to more than one person and before a change that reaches many, such as deleting a tag in use. Without it, such a call does nothing and the answer gives the number.',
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
  private holdMs: number;
  private gate: ToolGate;

  constructor(
    @Inject(MCP_CONFIG) private config: McpConfig,
    private moduleRef: ModuleRef,
    private audit: AuditLogService,
    @Optional() private load?: McpLoadService
  ) {
    const limits = readMcpLoadLimits(process.env);

    this.holdMs = holdMsFor({
      timeoutMs: config.timeoutMs,
      statementTimeoutMs: limits.statementTimeoutMs,
    });
    this.gate = new ToolGate(
      {
        total: limits.maxRunningTools,
        perUser: limits.maxRunningToolsPerUser,
        holdMs: this.holdMs,
      },
      this.logger
    );
    this.load?.watch(() => this.gate.occupancy);
  }

  async onModuleDestroy() {
    await this.handler.close();
  }

  private graphql() {
    this.executor ??= new GraphqlExecutor(
      this.moduleRef.get(GraphQLSchemaHost, { strict: false }).schema,
      { ...this.config, holdMs: this.holdMs }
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
      {
        capabilities: { tools: { listChanged: false } },
        ...(caller && {
          instructions: instructions({
            ...personContext(this.config, caller),
            website,
            mayWrite,
            dangerous: has(MCP_DANGEROUS_SCOPE),
            personalData: caller.personalData,
          }),
        }),
      }
    );

    this.offer(server, search, READS, caller);
    this.offer(server, fetchContent, READS, caller);
    this.offer(server, statistics, READS, caller);
    this.offer(server, comments, READS, caller);
    this.offer(server, design, READS, caller);

    if (mayWrite) {
      this.offer(server, saveDraft, SAVES, caller);
      this.offer(server, publish, GOES_LIVE, caller);
      this.offer(server, unpublish, GOES_LIVE, caller);
      this.offer(server, uploadImage, LOADS, caller);
      this.offer(server, moderateComments, GOES_LIVE, caller);
    }

    if (has(MCP_DANGEROUS_SCOPE)) {
      this.offer(server, changeDesign, GOES_LIVE, caller);
    }

    server.registerTool(
      'get_schema',
      {
        title: 'Describe the GraphQL schema',
        description: SCHEMA_DESCRIPTION,
        inputSchema: schemaInput,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async (question, context) =>
        this.run(
          'get_schema',
          caller,
          context.mcpReq.signal,
          async ({ session, scopes, personalData }) => ({
            text: this.graphql().describe(
              question,
              scopes,
              personalData,
              session
            ),
            isError: false,
          })
        )
    );

    server.registerTool(
      'graphql_query',
      {
        title: 'Run a GraphQL query',
        description: queryDescription(this.config),
        inputSchema: operationInput,
        annotations: { readOnlyHint: true, openWorldHint: true },
      },
      async ({ query, variables }, context) =>
        this.run(
          'graphql_query',
          caller,
          context.mcpReq.signal,
          ({ session, scopes, personalData }) =>
            this.graphql().run({
              kind: 'query',
              source: query,
              variables: variables ?? {},
              session,
              scopes,
              personalData,
              signal: context.mcpReq.signal,
            })
        )
    );

    if (mayWrite) {
      const dangerous = has(MCP_DANGEROUS_SCOPE);

      server.registerTool(
        'graphql_mutate',
        {
          title: 'Run a GraphQL mutation',
          description: mutateDescription({ dangerous }),
          inputSchema: confirmedInput,
          annotations: {
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: true,
          },
        },
        async (
          {
            query,
            variables = {},
            confirm,
          }: {
            query: string;
            variables?: Record<string, unknown>;
            confirm?: number;
          },
          context
        ) =>
          this.run(
            'graphql_mutate',
            caller,
            context.mcpReq.signal,
            async ({ session, scopes, personalData }) => {
              const as = {
                session,
                scopes,
                personalData,
                signal: context.mcpReq.signal,
              };
              const guarded = {
                schema: this.moduleRef.get(GraphQLSchemaHost, {
                  strict: false,
                }).schema,
                source: query,
                variables,
                confirm,
                lookup: (source: string, variables: Record<string, unknown>) =>
                  this.graphql().ask({
                    kind: 'query',
                    source,
                    variables,
                    ...as,
                  }),
              };
              const refusal =
                refuseBadRichText(guarded) ??
                (dangerous ? await refuseMailSend(guarded) : undefined) ??
                (await refuseWideChange(guarded));

              return refusal ?
                  { text: refusal, isError: true }
                : this.graphql().run({
                    kind: 'mutation',
                    source: query,
                    variables,
                    onMutation: this.recorder(session),
                    ...as,
                  });
            }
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
      async (input, context) =>
        this.run(tool.name, caller, context.mcpReq.signal, async caller => {
          const output = await tool.run(
            input,
            toolContext({
              executor: this.graphql(),
              config: this.config,
              caller,
              onMutation: this.recorder(caller.session),
              signal: context.mcpReq.signal,
            })
          );
          const text = fitToolAnswer(
            output,
            this.config.maxResponseBytes,
            tool.whenCut
          );
          const structured = JSON.parse(text);

          return structured.data === null && structured.truncated ?
              {
                text: 'The answer is too long. Ask for less: fewer results, a smaller page or one part of the text.',
                isError: true,
              }
            : { text, isError: false, structured };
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
    signal: AbortSignal | undefined,
    work: (caller: VerifiedToken) => Answer | Promise<Answer>
  ) {
    const started = Date.now();
    const log = (outcome: string, answer: string) =>
      this.logger.log(
        `${tool} ${outcome} client=${caller?.clientId} user=${caller?.session.user.id} ms=${Date.now() - started} bytes=${Buffer.byteLength(answer)}`
      );
    const count = (outcome: LoadOutcome) =>
      caller &&
      this.load?.record(caller.clientId, outcome, Date.now() - started);

    try {
      if (!caller) {
        throw new OperationRefused('Not signed in.');
      }

      if (caller.paused) {
        throw new OperationRefused(
          `${pausedBy(this.config)} Nothing was done. Tell the person: it works again once an administrator resumes it.`
        );
      }

      const leave = await this.gate.enter(caller.session.user.id, signal);

      try {
        const answer = await work(caller);
        log(answer.isError ? 'failed' : 'ok', answer.text);
        count(answer.isError ? 'error' : 'ok');

        return text(answer.text, answer.isError, answer.structured);
      } finally {
        leave();
      }
    } catch (error) {
      if (error instanceof OperationRefused) {
        log('refused', error.message);
        count(error instanceof LoadRefused ? 'refused' : 'error');

        return text(error.message, true);
      }

      // the name only: a message may quote the arguments
      this.logger.error(`${tool} failed: ${(error as Error)?.name}`);
      count('error');

      return text('The tool failed. Try again or ask for less.', true);
    }
  }
}
