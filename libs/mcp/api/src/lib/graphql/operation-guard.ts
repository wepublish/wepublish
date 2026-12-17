import {
  DocumentNode,
  FieldNode,
  FragmentDefinitionNode,
  getArgumentValues,
  getNamedType,
  getNullableType,
  getVariableValues,
  GraphQLError,
  GraphQLField,
  GraphQLNamedType,
  GraphQLSchema,
  isEnumType,
  isInputObjectType,
  isInterfaceType,
  isListType,
  isObjectType,
  Kind,
  OperationDefinitionNode,
  parse,
  SelectionSetNode,
  validate,
  ValuesOfCorrectTypeRule,
  visit,
} from 'graphql';

/** Why an operation does not run; the message is written for the model. */
export class OperationRefused extends Error {}

type CheckedOperation = {
  document: DocumentNode;
  operation: OperationDefinitionNode;
  operationName: string | undefined;
  rootFields: string[];
};

// A list without take/first is assumed to hold this many entries.
const DEFAULT_LIST_SIZE = 10;
const PAGE_SIZE_ARGUMENTS = ['take', 'first', 'limit'];
const MAX_TOKENS = 2000;
const MAX_ROOT_FIELDS = 20;
const MAX_REPEATS = 200;
const MAX_ERRORS = 20;
const MAX_ERROR_LENGTH = 1000;

type Cost = { complexity: number; depth: number; width: number };

function measure(
  document: DocumentNode,
  operation: OperationDefinitionNode,
  schema: GraphQLSchema,
  variables: Record<string, unknown>
): Cost {
  const fragments = new Map(
    document.definitions
      .filter(
        (definition): definition is FragmentDefinitionNode =>
          definition.kind === Kind.FRAGMENT_DEFINITION
      )
      .map(fragment => [fragment.name.value, fragment])
  );

  const pageSize = (
    field: FieldNode,
    definition: GraphQLField<unknown, unknown> | undefined
  ) => {
    const values =
      definition && getArgumentValues(definition, field, variables);
    const sizes = PAGE_SIZE_ARGUMENTS.map(name => values?.[name])
      .filter(value => typeof value === 'number')
      .map(Math.abs);

    return Math.max(0, ...sizes) || undefined;
  };

  const fragmentCosts = new Map<string, Cost>();

  const walkFragment = (
    name: string,
    selectionSet: SelectionSetNode | undefined,
    parent: GraphQLNamedType | undefined,
    pending: number | undefined
  ): Cost => {
    const key = `${name}:${pending}`;
    const cost = fragmentCosts.get(key) ?? walk(selectionSet, parent, pending);
    fragmentCosts.set(key, cost);

    return cost;
  };

  // A page size counts for the first list below the field that sets it:
  // articles(take: 50) { nodes { … } } is 50 nodes, not 50 pages of 10.
  const walk = (
    selectionSet: SelectionSetNode | undefined,
    parent: GraphQLNamedType | undefined,
    pending: number | undefined
  ): Cost => {
    let complexity = 0;
    let depth = 0;
    let width = 0;

    for (const selection of selectionSet?.selections ?? []) {
      let inner: Cost;

      if (selection.kind === Kind.FIELD) {
        if (selection.name.value.startsWith('__')) {
          continue;
        }

        const definition =
          isObjectType(parent) || isInterfaceType(parent) ?
            parent.getFields()[selection.name.value]
          : undefined;
        const size = pageSize(selection, definition);
        const type = definition && getNamedType(definition.type);

        if (definition && isListType(getNullableType(definition.type))) {
          const children = walk(selection.selectionSet, type, undefined);
          inner = {
            complexity:
              1 + (size ?? pending ?? DEFAULT_LIST_SIZE) * children.complexity,
            depth: 1 + children.depth,
            width: 1,
          };
        } else {
          const children = walk(selection.selectionSet, type, size ?? pending);
          inner = {
            complexity: 1 + children.complexity,
            depth: 1 + children.depth,
            width: 1,
          };
        }
      } else {
        const spread =
          selection.kind === Kind.FRAGMENT_SPREAD ?
            selection.name.value
          : undefined;
        const fragment =
          selection.kind === Kind.FRAGMENT_SPREAD ?
            fragments.get(selection.name.value)
          : selection;
        const condition = fragment?.typeCondition?.name.value;
        const type = condition ? schema.getType(condition) : parent;

        inner =
          spread ?
            walkFragment(spread, fragment?.selectionSet, type, pending)
          : walk(fragment?.selectionSet, type, pending);
      }

      complexity += inner.complexity;
      depth = Math.max(depth, inner.depth);
      width += inner.width;
    }

    return { complexity, depth, width };
  };

  const root =
    operation.operation === 'mutation' ?
      schema.getMutationType()
    : schema.getQueryType();

  return walk(operation.selectionSet, root ?? undefined, undefined);
}

export const shorten = (message: string) =>
  message.length > MAX_ERROR_LENGTH ?
    `${message.slice(0, MAX_ERROR_LENGTH)}…`
  : message;

export type WiderSchema = { schema: () => GraphQLSchema; because: string };

const MAX_NAMES = 60;
const UNKNOWN_NAME =
  /(?:does not exist in|is not defined by type|^Cannot query field "\w+" on type) "(\w+)"/;

const namesIn = (type: GraphQLNamedType | undefined) =>
  isEnumType(type) ? type.getValues().map(({ name }) => name)
  : isObjectType(type) || isInterfaceType(type) || isInputObjectType(type) ?
    Object.keys(type.getFields())
  : [];

const namesInstead = (messages: string[], schema: GraphQLSchema) => {
  const roots = [schema.getQueryType(), schema.getMutationType()];
  const types = new Set(
    messages.map(message => message.match(UNKNOWN_NAME)?.[1])
  );

  return [...types].flatMap(name => {
    const type = name ? schema.getType(name) : undefined;
    const names = namesIn(type);

    if (roots.some(root => root && root === type)) {
      return 'Find the right name with get_schema.';
    }

    return names.length ?
        `${name} has: ${names.slice(0, MAX_NAMES).join(', ')}${names.length > MAX_NAMES ? ', …' : '.'}`
      : [];
  });
};

const withoutSuggestion = (message: string) =>
  message.split(' Did you mean ', 1)[0];

const refuseOnErrors = (
  errors: readonly GraphQLError[],
  because?: string,
  schema?: GraphQLSchema
) => {
  if (errors.length) {
    const messages = errors
      .slice(0, MAX_ERRORS)
      .map(({ message }) =>
        shorten(because ? withoutSuggestion(message) : message)
      );

    throw new OperationRefused(
      [
        ...messages,
        ...(because ? [because]
        : schema ? namesInstead(messages, schema)
        : []),
      ].join('\n')
    );
  }
};

const reasonFor = (
  errors: readonly GraphQLError[],
  wider: WiderSchema[],
  errorsIn: (schema: GraphQLSchema) => readonly GraphQLError[]
) =>
  errors.length ?
    wider.find(({ schema }) => errorsIn(schema()).length < errors.length)
      ?.because
  : undefined;

const rootFieldsOf = (
  document: DocumentNode,
  { selectionSet }: { selectionSet: SelectionSetNode },
  seen = new Set<string>()
): string[] =>
  selectionSet.selections.flatMap(selection => {
    if (selection.kind === Kind.FIELD) {
      return selection.name.value.startsWith('__') ? [] : selection.name.value;
    }

    if (selection.kind === Kind.FRAGMENT_SPREAD) {
      if (seen.has(selection.name.value)) {
        return [];
      }

      seen.add(selection.name.value);
    }

    const fragment =
      selection.kind === Kind.INLINE_FRAGMENT ?
        selection
      : document.definitions.find(
          (definition): definition is FragmentDefinitionNode =>
            definition.kind === Kind.FRAGMENT_DEFINITION &&
            definition.name.value === selection.name.value
        );

    return fragment ? rootFieldsOf(document, fragment, seen) : [];
  });

function measureWithVariables(
  document: DocumentNode,
  operation: OperationDefinitionNode,
  schema: GraphQLSchema,
  filteredSchema: GraphQLSchema,
  variables: Record<string, unknown>,
  wider: WiderSchema[]
): Cost {
  const errorsIn = (schema: GraphQLSchema) =>
    getVariableValues(schema, operation.variableDefinitions ?? [], variables, {
      maxErrors: MAX_ERRORS,
    }).errors ?? [];
  const withheld = errorsIn(filteredSchema);

  refuseOnErrors(
    withheld,
    reasonFor(withheld, wider, errorsIn),
    filteredSchema
  );

  const { errors, coerced } = getVariableValues(
    schema,
    operation.variableDefinitions ?? [],
    variables,
    { maxErrors: MAX_ERRORS }
  );

  refuseOnErrors(errors ?? []);

  try {
    return measure(document, operation, schema, coerced ?? {});
  } catch (error) {
    if (error instanceof GraphQLError) {
      throw new OperationRefused(error.message);
    }

    throw error;
  }
}

/**
 * Everything checked on the parsed document before it may run. Strings are
 * never inspected: the operation type, introspection and the denylist are
 * read from the AST and the filtered schema.
 */
export function checkOperation({
  source,
  kind,
  variables,
  fullSchema,
  filteredSchema,
  maxDepth,
  maxComplexity,
  wider = [],
}: {
  source: string;
  kind: 'query' | 'mutation';
  variables: Record<string, unknown>;
  fullSchema: GraphQLSchema;
  filteredSchema: GraphQLSchema;
  maxDepth: number;
  maxComplexity: number;
  wider?: WiderSchema[];
}): CheckedOperation {
  let document: DocumentNode;

  try {
    document = parse(source, { maxTokens: MAX_TOKENS });
  } catch (error) {
    const { message } = error as Error;

    throw new OperationRefused(
      message.includes('tokens') ?
        `The document is longer than ${MAX_TOKENS} tokens. Put long values into \`variables\`, ask for fewer fields or split it.`
      : message
    );
  }

  const operations = document.definitions.filter(
    (definition): definition is OperationDefinitionNode =>
      definition.kind === Kind.OPERATION_DEFINITION
  );

  if (operations.length !== 1) {
    throw new OperationRefused(
      `Send exactly one operation per call, this document has ${operations.length}.`
    );
  }

  const [operation] = operations;

  if (operation.operation !== kind) {
    throw new OperationRefused(
      `This tool only runs a ${kind}, the document is a ${operation.operation}.`
    );
  }

  if (kind === 'mutation' && !filteredSchema.getMutationType()) {
    throw new OperationRefused('Writing is switched off on this instance.');
  }

  const repeats = new Map<string, number>();

  visit(document, {
    Field(field) {
      const name = (field.alias ?? field.name).value;
      const count = (repeats.get(name) ?? 0) + 1;
      repeats.set(name, count);

      if (count > MAX_REPEATS) {
        throw new OperationRefused(
          `"${name}" is in the document more than ${MAX_REPEATS} times. Ask for each field once, in a fragment if several places need it, or split the ${kind}.`
        );
      }

      if (
        field.name.value.startsWith('__') &&
        field.name.value !== '__typename'
      ) {
        throw new OperationRefused(
          `Introspection (${field.name.value}) is not available, use get_schema.`
        );
      }
    },
  });

  const errorsIn = (schema: GraphQLSchema) => validate(schema, document);
  const withheld = errorsIn(filteredSchema);

  refuseOnErrors(
    withheld,
    reasonFor(withheld, wider, errorsIn),
    filteredSchema
  );
  refuseOnErrors(validate(fullSchema, document, [ValuesOfCorrectTypeRule]));

  const { depth, complexity, width } = measureWithVariables(
    document,
    operation,
    fullSchema,
    filteredSchema,
    variables,
    wider
  );

  if (width > MAX_ROOT_FIELDS) {
    throw new OperationRefused(
      `The ${kind} has ${width} fields at the top level, at most ${MAX_ROOT_FIELDS} are allowed. Split it into several calls.`
    );
  }

  if (depth > maxDepth) {
    throw new OperationRefused(
      `The query reaches depth ${depth}, the limit is ${maxDepth}. Ask for fewer nested fields.`
    );
  }

  if (complexity > maxComplexity) {
    throw new OperationRefused(
      `The ${kind}'s complexity is ${complexity}, the limit is ${maxComplexity}. A list multiplies its fields by take (${DEFAULT_LIST_SIZE} if not set). Use a smaller take (${Math.ceil(complexity / maxComplexity)} times smaller) and page with skip, ask for fewer fields or split it.`
    );
  }

  return {
    document,
    operation,
    operationName: operation.name?.value,
    rootFields: rootFieldsOf(document, operation),
  };
}
