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
  isInterfaceType,
  isListType,
  isObjectType,
  Kind,
  OperationDefinitionNode,
  parse,
  SelectionSetNode,
  validate,
  visit,
} from 'graphql';

/** Why an operation does not run; the message is written for the model. */
export class OperationRefused extends Error {}

export type CheckedOperation = {
  document: DocumentNode;
  operation: OperationDefinitionNode;
  operationName: string | undefined;
};

// A list without take/first is assumed to hold this many entries.
const DEFAULT_LIST_SIZE = 10;
const PAGE_SIZE_ARGUMENTS = ['take', 'first', 'limit'];
const MAX_TOKENS = 20_000;

type Cost = { complexity: number; depth: number };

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

  // What a fragment costs, by name and the page size it is spread under.
  // Walking every spread again would take 2^n steps for n fragments that
  // each spread the next one twice, which validation lets through.
  const spreads = new Map<string, Cost>();

  // A page size counts for the first list below the field that sets it:
  // articles(take: 50) { nodes { … } } is 50 nodes, not 50 pages of 10.
  const walk = (
    selectionSet: SelectionSetNode | undefined,
    parent: GraphQLNamedType | undefined,
    pending: number | undefined
  ): Cost => {
    let complexity = 0;
    let depth = 0;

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
          };
        } else {
          const children = walk(selection.selectionSet, type, size ?? pending);
          inner = {
            complexity: 1 + children.complexity,
            depth: 1 + children.depth,
          };
        }
      } else if (selection.kind === Kind.FRAGMENT_SPREAD) {
        const key = `${selection.name.value} ${pending}`;
        const fragment = fragments.get(selection.name.value);

        inner =
          spreads.get(key) ??
          walk(
            fragment?.selectionSet,
            fragment && schema.getType(fragment.typeCondition.name.value),
            pending
          );
        spreads.set(key, inner);
      } else {
        const condition = selection.typeCondition?.name.value;

        inner = walk(
          selection.selectionSet,
          condition ? schema.getType(condition) : parent,
          pending
        );
      }

      complexity += inner.complexity;
      depth = Math.max(depth, inner.depth);
    }

    return { complexity, depth };
  };

  const root =
    operation.operation === 'mutation' ?
      schema.getMutationType()
    : schema.getQueryType();

  return walk(operation.selectionSet, root ?? undefined, undefined);
}

const refuseOnErrors = (errors: readonly GraphQLError[]) => {
  if (errors.length) {
    throw new OperationRefused(errors.map(error => error.message).join('\n'));
  }
};

function measureWithVariables(
  document: DocumentNode,
  operation: OperationDefinitionNode,
  schema: GraphQLSchema,
  variables: Record<string, unknown>
): Cost {
  const { errors, coerced } = getVariableValues(
    schema,
    operation.variableDefinitions ?? [],
    variables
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
}: {
  source: string;
  kind: 'query' | 'mutation';
  variables: Record<string, unknown>;
  fullSchema: GraphQLSchema;
  filteredSchema: GraphQLSchema;
  maxDepth: number;
  maxComplexity: number;
}): CheckedOperation {
  let document: DocumentNode;

  try {
    document = parse(source, { maxTokens: MAX_TOKENS });
  } catch (error) {
    throw new OperationRefused((error as Error).message);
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

  visit(document, {
    Field(field) {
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

  refuseOnErrors(validate(filteredSchema, document));
  refuseOnErrors(validate(fullSchema, document));

  const { depth, complexity } = measureWithVariables(
    document,
    operation,
    fullSchema,
    variables
  );

  if (depth > maxDepth) {
    throw new OperationRefused(
      `The query reaches depth ${depth}, the limit is ${maxDepth}. Ask for fewer nested fields.`
    );
  }

  if (complexity > maxComplexity) {
    throw new OperationRefused(
      `The query's complexity is ${complexity}, the limit is ${maxComplexity}. Ask for fewer fields or a smaller take.`
    );
  }

  return { document, operation, operationName: operation.name?.value };
}
