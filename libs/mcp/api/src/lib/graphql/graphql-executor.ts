import { Logger } from '@nestjs/common';
import { DocumentNode, execute, ExecutionResult, GraphQLSchema } from 'graphql';
import { UserSession } from '@wepublish/authentication/api';
import { hasPermission, permissionsOf } from '@wepublish/permissions/api';
import { CANCELLED, LoadRefused } from '../load/limits';
import { MCP_DANGEROUS_SCOPE, MCP_WRITE_SCOPE } from '../mcp.config';
import { describeSchema, SchemaQuestion } from './describe-schema';
import {
  checkOperation,
  OperationRefused,
  shorten,
  WiderSchema,
} from './operation-guard';
import { OperationSlots } from './operation-slots';
import { fitAnswer } from './fit-answer';
import { listHints } from './list-paging';
import { neededPermissions } from './needed-permissions';
import { withPlainIds, withPlainIdsInDocument } from './plain-ids';
import { filterSchema } from './schema-filter';

type ExecutorConfig = {
  writeEnabled: boolean;
  maxDepth: number;
  maxComplexity: number;
  timeoutMs: number;
  maxResponseBytes: number;
  maxRunningPerUser?: number;
  holdMs?: number;
};

export type Answer = {
  text: string;
  isError: boolean;
  structured?: Record<string, unknown>;
};

export type OperationRequest = {
  kind: 'query' | 'mutation';
  source: string;
  variables: Record<string, unknown>;
  session: UserSession;
  scopes: string[];
  personalData?: boolean;
  /** Called once a mutation has run, also after a timeout; never gets its payload. */
  onMutation?: (outcome: { mutations: string[]; success: boolean }) => void;
  signal?: AbortSignal;
};

type AnswerError = { message: string; path?: readonly (string | number)[] };

const listed = (keys: string[]) =>
  keys.length > 1 ?
    `${keys.slice(0, -1).join(', ')} and ${keys[keys.length - 1]}`
  : keys[0];

const ranBefore = (keys: string[], errors: AnswerError[]) => {
  const failed = new Set(errors.map(({ path }) => path?.[0]));
  const stop = Math.max(...keys.map((key, at) => (failed.has(key) ? at : -1)));
  const ran = keys.slice(0, Math.max(stop, 0)).filter(key => !failed.has(key));
  const after = keys.slice(stop + 1);

  return ran.length ?
      `GraphQL shows no data when a field of a mutation fails like ${keys[stop]}, but ${listed(ran)} ran before it and ${ran.length > 1 ? 'are' : 'is'} done.${after.length ? ` ${listed(after)} did not run.` : ''} Send again only what failed or did not run.`
    : undefined;
};

const withoutCode = (message: string) =>
  /^\s*Invalid `[^`\n]*` invocation/.test(message) ?
    (message.trim().split('\n').at(-1) ?? '')
  : message;

type Limits = Pick<ExecutorConfig, 'maxDepth' | 'maxComplexity'>;

const UNLIMITED: Limits = { maxDepth: Infinity, maxComplexity: Infinity };

const TELL = 'Tell the person, and do not look for another way.';
const PERSONAL = `This is personal data, and the privacy mode is on. Leave it out. ${TELL}`;
const WRITE = `This connection may only read: the person can connect again with the level for writing, if an administrator allows it. ${TELL}`;
const DANGEROUS = `This needs the level for dangerous actions: the person can connect again with it, if an administrator allows it. ${TELL}`;
const BOTH = `This needs the level for dangerous actions, and the privacy mode switched off. ${TELL}`;
const NEVER = `This is never available over this connection. ${TELL}`;

const MAX_RUNNING_PER_USER = 4;
const MAX_RUNNING = 10;
const HOLD_AT_MOST_TIMEOUTS = 10;

const MAX_ERRORS = 20;
const EMAIL_ADDRESS = /[^\s<>()[\]"'`,;:@]{1,64}@[^\s<>()[\]"'`,;:]{1,255}/g;

const NO_PERMISSION =
  'Forbidden: the signed-in user lacks the permission for this field. Do not retry; tell the user.';

/**
 * Runs GraphQL for /mcp on the API's own schema, in this process, as the
 * signed-in user: the resolvers and their permission checks are the ones the
 * editor goes through. Every document is checked first (`checkOperation`).
 */
export class GraphqlExecutor {
  private filtered = new Map<string, GraphQLSchema>();
  private slots: OperationSlots;
  private needed?: ReturnType<typeof neededPermissions>;

  constructor(
    private schema: GraphQLSchema,
    private config: ExecutorConfig
  ) {
    const holdMs = config.holdMs ?? config.timeoutMs * HOLD_AT_MOST_TIMEOUTS;

    this.slots = new OperationSlots({
      perUser: config.maxRunningPerUser ?? MAX_RUNNING_PER_USER,
      total: MAX_RUNNING,
      waitMs: config.timeoutMs,
      holdMs,
      onReclaim: () =>
        new Logger('McpGraphql').warn(
          `An operation ran longer than ${holdMs} ms; its slot was given back although it may still run.`
        ),
    });
  }

  private schemaFor(scopes: string[], personalData: boolean) {
    const writeEnabled =
      this.config.writeEnabled && scopes.includes(MCP_WRITE_SCOPE);
    const dangerous = writeEnabled && scopes.includes(MCP_DANGEROUS_SCOPE);
    const key = `${writeEnabled}:${dangerous}:${personalData}`;
    const filtered =
      this.filtered.get(key) ??
      filterSchema(this.schema, { writeEnabled, dangerous, personalData });

    this.filtered.set(key, filtered);

    return filtered;
  }

  private widerThan(scopes: string[], personalData: boolean): WiderSchema[] {
    const { writeEnabled } = this.config;
    const write = [...scopes, MCP_WRITE_SCOPE];
    const dangerous = [...write, MCP_DANGEROUS_SCOPE];
    const wider = (
      isWider: boolean,
      scopes: string[],
      withPersonalData: boolean,
      because: string
    ): WiderSchema[] =>
      isWider ?
        [{ schema: () => this.schemaFor(scopes, withPersonalData), because }]
      : [];
    const mayWrite = scopes.includes(MCP_WRITE_SCOPE);
    const mayGrow = writeEnabled && !scopes.includes(MCP_DANGEROUS_SCOPE);

    return [
      ...wider(!personalData, scopes, true, PERSONAL),
      ...wider(writeEnabled && !mayWrite, write, personalData, WRITE),
      ...wider(mayGrow, dangerous, personalData, DANGEROUS),
      ...wider(mayGrow && !personalData, dangerous, true, BOTH),
      { schema: () => this.schema, because: NEVER },
    ];
  }

  public describe(
    question: SchemaQuestion,
    scopes: string[],
    personalData = false,
    session?: UserSession
  ): string {
    this.needed ??= neededPermissions();

    return describeSchema(
      this.schemaFor(scopes, personalData),
      question,
      this.widerThan(scopes, personalData),
      coordinate => {
        const permissions = this.needed?.get(coordinate);

        return (
          !!session &&
          !!permissions &&
          !hasPermission(permissions, permissionsOf(session))
        );
      },
      this.config.maxResponseBytes
    );
  }

  public async run(request: OperationRequest): Promise<Answer> {
    const { data, errors, document, rootKeys } = await this.execute(
      {
        ...request,
        source: withPlainIdsInDocument(request.source),
        variables: withPlainIds(request.variables),
      },
      this.config
    );
    const note =
      request.kind === 'mutation' && !data && errors.length ?
        ranBefore(rootKeys, errors)
      : undefined;

    return {
      text: fitAnswer(
        { ...(errors.length && { errors }), ...(note && { note }), data },
        this.config.maxResponseBytes,
        {
          listHint: listHints(
            this.schemaFor(request.scopes, request.personalData ?? false),
            document
          ),
        }
      ),
      isError: !data || (request.kind === 'mutation' && errors.length > 0),
    };
  }

  public async ask<Data>(request: OperationRequest) {
    const { data, errors } = await this.execute(request, UNLIMITED);

    return { data: data as Data | null | undefined, errors };
  }

  private async execute(
    {
      kind,
      source,
      variables,
      session,
      scopes,
      personalData = false,
      onMutation,
      signal,
    }: OperationRequest,
    { maxDepth, maxComplexity }: Limits
  ): Promise<{
    data: ExecutionResult['data'];
    errors: AnswerError[];
    document: DocumentNode;
    rootKeys: string[];
  }> {
    // Checked here as well as by tool registration and the filtered schema.
    if (kind === 'mutation' && !this.config.writeEnabled) {
      throw new OperationRefused('Writing is switched off on this instance.');
    }

    if (kind === 'mutation' && !scopes.includes(MCP_WRITE_SCOPE)) {
      throw new OperationRefused(
        `Writing needs the ${MCP_WRITE_SCOPE} scope, which this connection was not granted.`
      );
    }

    const { document, operationName, rootFields, rootKeys } = checkOperation({
      source,
      kind,
      variables,
      fullSchema: this.schema,
      filteredSchema: this.schemaFor(scopes, personalData),
      maxDepth,
      maxComplexity,
      wider: this.widerThan(scopes, personalData),
    });

    const release = await this.slots.take(session.user.id, signal);

    if (!release && signal?.aborted) {
      throw new OperationRefused(CANCELLED);
    }

    if (!release) {
      throw new LoadRefused(
        `Too much is running at the moment; this ${kind} was not started. Wait a moment, then send it again, one at a time.`
      );
    }

    const execution = Promise.resolve().then(() =>
      execute({
        schema: this.schema,
        document,
        operationName,
        variableValues: variables,
        contextValue: {
          req: {
            user: session,
            headers: { preview: 'preview' },
            withoutPersonalData: !personalData,
            query: {},
            body: {},
          },
        },
      })
    );

    execution.then(release, release);

    if (kind === 'mutation') {
      execution.then(
        ({ errors }) =>
          onMutation?.({ mutations: rootFields, success: !errors?.length }),
        () => onMutation?.({ mutations: rootFields, success: false })
      );
    }

    const result = await this.withTimeout(execution, kind);

    return {
      data: result.data,
      document,
      rootKeys,
      errors: (result.errors ?? [])
        .slice(0, MAX_ERRORS)
        .map(({ message, path }) => ({
          message:
            /^Forbidden/.test(message) ? NO_PERMISSION
            : personalData ? shorten(withoutCode(message))
            : shorten(withoutCode(message).replace(EMAIL_ADDRESS, '[email]')),
          path,
        })),
    };
  }

  private withTimeout(
    work: Promise<ExecutionResult>,
    kind: 'query' | 'mutation'
  ) {
    let timer: NodeJS.Timeout | undefined;
    const advice =
      kind === 'mutation' ?
        'It keeps running and may still be applied: do not repeat it, check with graphql_query whether it was.'
      : 'Ask for less.';

    return Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new OperationRefused(
                `The ${kind} did not finish within ${this.config.timeoutMs} ms. ${advice}`
              )
            ),
          this.config.timeoutMs
        );
      }),
    ]).finally(() => clearTimeout(timer));
  }
}
