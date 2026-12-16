import {
  execute,
  ExecutionResult,
  GraphQLField,
  GraphQLObjectType,
  GraphQLSchema,
  printType,
} from 'graphql';
import { UserSession } from '@wepublish/authentication/api';
import { MCP_DANGEROUS_SCOPE, MCP_WRITE_SCOPE } from '../mcp.config';
import { checkOperation, OperationRefused } from './operation-guard';
import { filterSchema } from './schema-filter';

export type ExecutorConfig = {
  writeEnabled: boolean;
  maxDepth: number;
  maxComplexity: number;
  timeoutMs: number;
  maxResponseBytes: number;
};

const MAX_TYPES_PER_CALL = 20;

const firstLine = (text: string | null | undefined) =>
  text?.trim().split('\n')[0]?.trim();

const describeField = (name: string, field: GraphQLField<unknown, unknown>) => {
  const args =
    field.args.length ?
      `(${field.args.map(arg => `${arg.name}: ${arg.type}`).join(', ')})`
    : '';
  const description = firstLine(field.description);

  return `- ${name}${args}: ${field.type}${description ? ` — ${description}` : ''}`;
};

const describeRoot = (
  title: string,
  type: GraphQLObjectType | null | undefined
) =>
  type ?
    [
      `${title}:`,
      ...Object.entries(type.getFields()).map(([name, field]) =>
        describeField(name, field)
      ),
    ].join('\n')
  : undefined;

/**
 * Runs GraphQL for /mcp on the API's own schema, in this process, as the
 * signed-in user: the resolvers and their permission checks are the ones the
 * editor goes through. Every document is checked first (`checkOperation`).
 */
export class GraphqlExecutor {
  private filtered = new Map<string, GraphQLSchema>();

  constructor(
    private schema: GraphQLSchema,
    private config: ExecutorConfig
  ) {}

  private schemaFor(scopes: string[]) {
    const writeEnabled =
      this.config.writeEnabled && scopes.includes(MCP_WRITE_SCOPE);
    const dangerous = writeEnabled && scopes.includes(MCP_DANGEROUS_SCOPE);
    const key = `${writeEnabled}:${dangerous}`;
    const filtered =
      this.filtered.get(key) ??
      filterSchema(this.schema, { writeEnabled, dangerous });

    this.filtered.set(key, filtered);

    return filtered;
  }

  /** `get_schema`: the root fields, or the types asked for. */
  public describe(types: string[], scopes: string[]): string {
    const schema = this.schemaFor(scopes);

    if (!types.length) {
      return [
        describeRoot('Query fields', schema.getQueryType()),
        describeRoot('Mutation fields', schema.getMutationType()),
        'Call get_schema with `types` to see the fields of a type.',
      ]
        .filter(Boolean)
        .join('\n\n');
    }

    return types
      .slice(0, MAX_TYPES_PER_CALL)
      .map(name => {
        const type = schema.getType(name);

        return type && !name.startsWith('__') ?
            printType(type)
          : `# ${name}: no such type`;
      })
      .join('\n\n');
  }

  public async run({
    kind,
    source,
    variables,
    session,
    scopes,
    onMutation,
  }: {
    kind: 'query' | 'mutation';
    source: string;
    variables: Record<string, unknown>;
    session: UserSession;
    scopes: string[];
    /** Called once a mutation has run, also after a timeout; never gets its payload. */
    onMutation?: (outcome: {
      operationName: string | undefined;
      success: boolean;
    }) => void;
  }): Promise<string> {
    // Checked here as well as by tool registration and the filtered schema.
    if (kind === 'mutation' && !this.config.writeEnabled) {
      throw new OperationRefused('Writing is switched off on this instance.');
    }

    if (kind === 'mutation' && !scopes.includes(MCP_WRITE_SCOPE)) {
      throw new OperationRefused(
        `Writing needs the ${MCP_WRITE_SCOPE} scope, which this connection was not granted.`
      );
    }

    const { document, operationName } = checkOperation({
      source,
      kind,
      variables,
      fullSchema: this.schema,
      filteredSchema: this.schemaFor(scopes),
      maxDepth: this.config.maxDepth,
      maxComplexity: this.config.maxComplexity,
    });

    const execution = Promise.resolve(
      execute({
        schema: this.schema,
        document,
        operationName,
        variableValues: variables,
        contextValue: {
          req: { user: session, headers: {}, query: {}, body: {} },
        },
      })
    );

    if (kind === 'mutation') {
      execution.then(
        ({ errors }) =>
          onMutation?.({ operationName, success: !errors?.length }),
        () => onMutation?.({ operationName, success: false })
      );
    }

    const result = await this.withTimeout(execution, kind);

    return this.truncate(
      JSON.stringify({
        data: result.data,
        ...(result.errors?.length && {
          errors: result.errors.map(({ message, path }) => ({
            message,
            path,
          })),
        }),
      })
    );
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

  private truncate(text: string) {
    const bytes = Buffer.byteLength(text);

    if (bytes <= this.config.maxResponseBytes) {
      return text;
    }

    const start = new TextDecoder().decode(
      Buffer.from(text).subarray(0, this.config.maxResponseBytes),
      { stream: true }
    );

    return `${start}

[Truncated: the answer has ${bytes} bytes, only the first ${this.config.maxResponseBytes} are shown. Ask for fewer fields or a smaller take, and page with skip.]`;
  }
}
