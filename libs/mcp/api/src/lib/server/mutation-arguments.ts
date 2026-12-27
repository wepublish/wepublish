import {
  astFromValue,
  DocumentNode,
  FieldNode,
  FragmentDefinitionNode,
  getArgumentValues,
  getVariableValues,
  GraphQLField,
  GraphQLInputType,
  GraphQLSchema,
  Kind,
  OperationDefinitionNode,
  OperationTypeNode,
  parse,
  SelectionSetNode,
  valueFromASTUntyped,
  visit,
} from 'graphql';
import { withPlainIds, withPlainIdsInDocument } from '../graphql/plain-ids';

export type Lookup = (
  source: string,
  variables: Record<string, unknown>
) => Promise<{ data?: unknown; errors: { message: string }[] }>;

export class Uncounted extends Error {}

export type MutationCall = {
  name: string;
  args: Record<string, unknown>;
  definition: GraphQLField<unknown, unknown>;
};

const withStringIds = (document: DocumentNode, schema: GraphQLSchema) =>
  schema.getType('ID') ? document : (
    visit(document, {
      NamedType: type =>
        type.name.value === 'ID' ?
          { ...type, name: { ...type.name, value: 'String' } }
        : undefined,
    })
  );

export const external = (value: unknown, type: GraphQLInputType) => {
  const ast = astFromValue(value, type);

  return ast ? valueFromASTUntyped(ast) : undefined;
};

export const externalArgs = ({ args, definition }: MutationCall) =>
  Object.fromEntries(
    definition.args
      .map(({ name, type }) => [name, external(args[name], type)] as const)
      .filter(([, value]) => value !== undefined)
  );

const fieldsOf = (
  set: SelectionSetNode,
  fragments: Map<string, FragmentDefinitionNode>,
  seen = new Set<string>()
): FieldNode[] =>
  set.selections.flatMap(selection => {
    if (selection.kind === Kind.FIELD) {
      return [selection];
    }

    if (selection.kind === Kind.INLINE_FRAGMENT) {
      return fieldsOf(selection.selectionSet, fragments, seen);
    }

    const fragment = fragments.get(selection.name.value);

    if (!fragment || seen.has(fragment.name.value)) {
      return [];
    }

    seen.add(fragment.name.value);

    return fieldsOf(fragment.selectionSet, fragments, seen);
  });

const fieldsNamed = (document: DocumentNode, names: readonly string[]) => {
  const fragments = new Map(
    document.definitions
      .filter(
        (definition): definition is FragmentDefinitionNode =>
          definition.kind === Kind.FRAGMENT_DEFINITION
      )
      .map(fragment => [fragment.name.value, fragment])
  );

  return document.definitions
    .filter(
      (definition): definition is OperationDefinitionNode =>
        definition.kind === Kind.OPERATION_DEFINITION &&
        definition.operation === OperationTypeNode.MUTATION
    )
    .flatMap(operation =>
      fieldsOf(operation.selectionSet, fragments).map(field => ({
        operation,
        field,
      }))
    )
    .filter(({ field }) => names.includes(field.name.value));
};

export function mutationCalls(
  schema: GraphQLSchema,
  source: string,
  variables: Record<string, unknown>,
  names: readonly string[]
): MutationCall[] {
  let document: DocumentNode;

  try {
    document = withStringIds(parse(withPlainIdsInDocument(source)), schema);
  } catch {
    return [];
  }

  const mutations = schema.getMutationType()?.getFields() ?? {};

  return fieldsNamed(document, names).flatMap(({ operation, field }) => {
    const definition = mutations[field.name.value];
    const coerced = getVariableValues(
      schema,
      operation.variableDefinitions ?? [],
      withPlainIds(variables)
    );

    if (!definition || !coerced.coerced) {
      return [];
    }

    try {
      return [
        {
          name: field.name.value,
          args: getArgumentValues(definition, field, coerced.coerced),
          definition,
        },
      ];
    } catch {
      return [];
    }
  });
}

export const answerOf = async <Data>(
  lookup: Lookup,
  source: string,
  variables: Record<string, unknown>
) => {
  const { data, errors } = await lookup(source, variables);

  if (errors.length || !data) {
    throw new Uncounted(errors[0]?.message ?? 'No answer.');
  }

  return data as Data;
};
