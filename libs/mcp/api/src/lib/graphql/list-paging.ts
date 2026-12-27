import {
  DocumentNode,
  FieldNode,
  FragmentDefinitionNode,
  getNamedType,
  getNullableType,
  GraphQLField,
  GraphQLNamedType,
  GraphQLSchema,
  isInterfaceType,
  isListType,
  isObjectType,
  Kind,
  OperationDefinitionNode,
  SelectionSetNode,
} from 'graphql';
import { BLOCKS_HINT } from './fit-answer';

type Step = { field?: GraphQLField<unknown, unknown> } | 'index';

const MOST_QUERIES = 2;

const hasSkip = (field: GraphQLField<unknown, unknown> | undefined) =>
  !!field?.args.some(({ name }) => name === 'skip');

const pagedQueriesOf = (
  schema: GraphQLSchema,
  item: GraphQLNamedType,
  except: string | undefined
) =>
  Object.values(schema.getQueryType()?.getFields() ?? {})
    .filter(field => field.name !== except && hasSkip(field))
    .filter(field => {
      const type = getNamedType(field.type);
      const nodes = isObjectType(type) ? type.getFields()['nodes'] : undefined;

      return (
        (type === item && isListType(getNullableType(field.type))) ||
        (!!nodes && getNamedType(nodes.type) === item)
      );
    })
    .slice(0, MOST_QUERIES)
    .map(({ name }) => `${name}(skip:)`);

export function listHints(schema: GraphQLSchema, document: DocumentNode) {
  const fragments = new Map(
    document.definitions
      .filter(
        (definition): definition is FragmentDefinitionNode =>
          definition.kind === Kind.FRAGMENT_DEFINITION
      )
      .map(fragment => [fragment.name.value, fragment])
  );
  const operation = document.definitions.find(
    (definition): definition is OperationDefinitionNode =>
      definition.kind === Kind.OPERATION_DEFINITION
  );

  const fieldIn = (
    selectionSet: SelectionSetNode | undefined,
    parent: GraphQLNamedType | undefined,
    name: string,
    seen = new Set<string>()
  ): { node: FieldNode; parent: GraphQLNamedType | undefined } | undefined => {
    for (const selection of selectionSet?.selections ?? []) {
      if (selection.kind === Kind.FIELD) {
        if ((selection.alias ?? selection.name).value === name) {
          return { node: selection, parent };
        }

        continue;
      }

      if (
        selection.kind === Kind.FRAGMENT_SPREAD &&
        seen.has(selection.name.value)
      ) {
        continue;
      }

      const fragment =
        selection.kind === Kind.INLINE_FRAGMENT ?
          selection
        : (seen.add(selection.name.value), fragments.get(selection.name.value));
      const condition = fragment?.typeCondition?.name.value;
      const found =
        fragment &&
        fieldIn(
          fragment.selectionSet,
          condition ? (schema.getType(condition) ?? undefined) : parent,
          name,
          seen
        );

      if (found) {
        return found;
      }
    }

    return undefined;
  };

  const stepsOf = (segments: string[]) => {
    const steps: Step[] = [];
    let selectionSet = operation?.selectionSet;
    let parent: GraphQLNamedType | undefined =
      (operation?.operation === 'mutation' ?
        schema.getMutationType()
      : schema.getQueryType()) ?? undefined;

    for (const segment of segments) {
      if (/^\d+$/.test(segment)) {
        steps.push('index');
        continue;
      }

      const found = fieldIn(selectionSet, parent, segment);
      const owner = found?.parent;
      const field =
        found && (isObjectType(owner) || isInterfaceType(owner)) ?
          owner.getFields()[found.node.name.value]
        : undefined;

      steps.push({ field });
      selectionSet = found?.node.selectionSet;
      parent = field && getNamedType(field.type);
    }

    return steps;
  };

  return (path: string, shown: number) => {
    const segments = path.split('.');
    const steps = stepsOf(segments);

    for (let at = steps.length - 1; at >= 0; at--) {
      const step = steps[at];

      if (step === 'index') {
        break;
      }

      if (hasSkip(step.field)) {
        return `go on with skip of ${segments.slice(0, at + 1).join('.')} raised by ${shown}`;
      }
    }

    const last = steps.at(-1);
    const list = last === 'index' ? undefined : last?.field;
    const instead =
      list ? pagedQueriesOf(schema, getNamedType(list.type), list.name) : [];

    return (
      instead.length ?
        `cannot be paged: page through ${instead.join(' or ')} instead`
      : segments.at(-1) === 'blocks' ? BLOCKS_HINT
      : list?.args.some(({ name }) => name === 'filter') ?
        'cannot be paged: use a filter'
      : 'cannot be paged'
    );
  };
}
