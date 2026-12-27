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
  isUnionType,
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
  rootKeys: string[];
};

// A list without take/first is assumed to hold this many entries.
const DEFAULT_LIST_SIZE = 10;
const PAGE_SIZE_ARGUMENTS = ['take', 'first', 'limit'];
const MAX_PAGE = 100;
const MAX_TOKENS = 2000;
const MAX_ROOT_FIELDS = 20;
const MAX_REPEATS = 200;
const MAX_ERRORS = 20;
const MAX_ERROR_LENGTH = 1000;

const PRICES: Record<string, number> = {
  subscriptionSummary: 1000,
  revenueSummary: 1000,
  peerArticles: 1000,
  importedEvents: 1000,
  phrase: 500,
  hotAndTrending: 500,
};
const SEARCH = {
  field: 'articles',
  label: 'articles with filter.body',
  price: 500,
};

type Cost = { complexity: number; depth: number; width: number; extra: number };

type Values = Record<string, unknown> | undefined;

const isSearch = (values: Values) => {
  const filter = values?.['filter'];

  return (
    typeof filter === 'object' &&
    filter !== null &&
    typeof (filter as Record<string, unknown>)['body'] === 'string' &&
    (filter as Record<string, unknown>)['body'] !== ''
  );
};

const priceOf = (name: string, values: Values) =>
  name in PRICES ? { label: name, price: PRICES[name] }
  : name === SEARCH.field && isSearch(values) ? SEARCH
  : undefined;

function measure(
  document: DocumentNode,
  operation: OperationDefinitionNode,
  schema: GraphQLSchema,
  variables: Record<string, unknown>
): Cost & { priced: Map<string, number> } {
  const fragments = new Map(
    document.definitions
      .filter(
        (definition): definition is FragmentDefinitionNode =>
          definition.kind === Kind.FRAGMENT_DEFINITION
      )
      .map(fragment => [fragment.name.value, fragment])
  );
  const query = schema.getQueryType();
  const priced = new Map<string, number>();

  const pageSize = (
    values: Values,
    definition: GraphQLField<unknown, unknown> | undefined
  ) => {
    const take = values?.['take'];

    if (
      [...PAGE_SIZE_ARGUMENTS, 'skip']
        .map(name => values?.[name])
        .some(value => typeof value === 'number' && value < 0)
    ) {
      throw new OperationRefused('skip and take must be 0 or more.');
    }

    if (
      typeof take === 'number' &&
      take > MAX_PAGE &&
      definition &&
      getNamedType(definition.type).name.startsWith('Paginated')
    ) {
      throw new OperationRefused(
        `take is at most ${MAX_PAGE}: send take: ${MAX_PAGE} and page with skip.`
      );
    }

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
    let extra = 0;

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
        const values =
          definition && getArgumentValues(definition, selection, variables);
        const size = pageSize(values, definition);
        const type = definition && getNamedType(definition.type);
        const price =
          parent && parent === query ?
            priceOf(selection.name.value, values)
          : undefined;
        const own = price?.price ?? 1;

        if (price) {
          priced.set(price.label, price.price);
        }

        if (definition && isListType(getNullableType(definition.type))) {
          const children = walk(selection.selectionSet, type, undefined);
          const entries = size ?? pending ?? DEFAULT_LIST_SIZE;
          inner = {
            complexity: own + entries * children.complexity,
            depth: 1 + children.depth,
            width: 1,
            extra: own - 1 + entries * children.extra,
          };
        } else {
          const children = walk(selection.selectionSet, type, size ?? pending);
          inner = {
            complexity: own + children.complexity,
            depth: 1 + children.depth,
            width: 1,
            extra: own - 1 + children.extra,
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
      extra += inner.extra;
    }

    return { complexity, depth, width, extra };
  };

  const root =
    operation.operation === 'mutation' ? schema.getMutationType() : query;

  return {
    ...walk(operation.selectionSet, root ?? undefined, undefined),
    priced,
  };
}

const tooComplex = (
  kind: 'query' | 'mutation',
  maxComplexity: number,
  { complexity, extra, priced }: ReturnType<typeof measure>
) => {
  const head = `The ${kind}'s complexity is ${complexity}, the limit is ${maxComplexity}.`;
  const lists = `A list multiplies its fields by take (${DEFAULT_LIST_SIZE} if not set).`;

  if (!priced.size) {
    return `${head} ${lists} Use a smaller take (${Math.ceil(complexity / maxComplexity)} times smaller) and page with skip, ask for fewer fields or split it.`;
  }

  const groups = [...new Set(priced.values())]
    .sort((a, b) => b - a)
    .map(
      price =>
        `${[...priced]
          .filter(([, other]) => other === price)
          .map(([label]) => label)
          .join(' and ')} ${price} each`
    );
  const note = `Some fields start many database queries and count more: ${groups.join(', ')}.`;
  const split = `the ${kind} into several calls with fewer of them in each.`;

  return complexity - extra <= maxComplexity / 2 ?
      `${head} ${note} Split ${split}`
    : `${head} ${lists} ${note} Use a smaller take and page with skip, ask for fewer fields or split ${split}`;
};

export const shorten = (message: string) =>
  message.length > MAX_ERROR_LENGTH ?
    `${message.slice(0, MAX_ERROR_LENGTH)}…`
  : message;

export type WiderSchema = { schema: () => GraphQLSchema; because: string };

const MAX_NAMES = 60;
const NAMED_TYPE = [
  /(?:does not exist in|is not defined by type|^Cannot query field "\w+" on type) "(\w+)"/,
  /^Field "\w+" of type "\[*(\w+)[\]!]*" must have a selection of subfields/,
];

const namesIn = (type: GraphQLNamedType | undefined) =>
  isEnumType(type) ? type.getValues().map(({ name }) => name)
  : isObjectType(type) || isInterfaceType(type) || isInputObjectType(type) ?
    Object.keys(type.getFields())
  : [];

const namesInstead = (messages: string[], schema: GraphQLSchema) => {
  const roots = [schema.getQueryType(), schema.getMutationType()];
  const types = new Set(
    messages.map(message =>
      NAMED_TYPE.map(pattern => message.match(pattern)?.[1]).find(Boolean)
    )
  );

  return [...types].flatMap(name => {
    const type = name ? schema.getType(name) : undefined;
    const names = namesIn(type);

    if (isObjectType(type) && names.includes('nodes')) {
      return `${name} is a list: put the fields into nodes { … }. It has: ${names.join(', ')}.`;
    }

    if (roots.some(root => root && root === type)) {
      return 'Find the right name with get_schema.';
    }

    if (isUnionType(type)) {
      return `${name} is one of several types: ask for their fields with ... on <type> { … }, and for __typename to know which it is. Its types: ${type
        .getTypes()
        .map(member => member.name)
        .join(', ')}.`;
    }

    return names.length ?
        `${name} has: ${names.slice(0, MAX_NAMES).join(', ')}${names.length > MAX_NAMES ? ', …' : '.'}`
      : [];
  });
};

const UNKNOWN_FIELD = /^Cannot query field ("\w+") on type ("\w+")\.$/;

const onePerType = (messages: string[]) => {
  const fields = new Map<string, string[]>();

  return messages
    .filter(message => {
      const [, field, type] = message.match(UNKNOWN_FIELD) ?? [];
      const others = fields.get(type);

      if (type) {
        fields.set(type, [...(others ?? []), field]);
      }

      return !others;
    })
    .map(message => {
      const [, , type] = message.match(UNKNOWN_FIELD) ?? [];

      return type ?
          `Cannot query field ${fields.get(type)?.join(', ')} on type ${type}.`
        : message;
    });
};

const withoutSuggestion = (message: string) =>
  message.split(' Did you mean ', 1)[0];

const QUOTED_ENUM =
  /^Enum "\w+" cannot represent non-enum value: "(\w+)"\. Did you mean the enum value "\1"/;

const enumHint = (messages: string[]) => {
  const value = messages
    .map(message => message.match(QUOTED_ENUM)?.[1])
    .find(Boolean);

  return value ?
      [`Write the value of an enum without quotes: ${value}, not "${value}".`]
    : [];
};

const refuseOnErrors = (
  errors: readonly GraphQLError[],
  because?: string,
  schema?: GraphQLSchema
) => {
  if (errors.length) {
    const messages = errors
      .slice(0, MAX_ERRORS)
      .map(({ message }) =>
        shorten(
          because || QUOTED_ENUM.test(message) ?
            withoutSuggestion(message)
          : message
        )
      );

    throw new OperationRefused(
      [
        ...onePerType(messages),
        ...enumHint(errors.slice(0, MAX_ERRORS).map(({ message }) => message)),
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
): FieldNode[] =>
  selectionSet.selections.flatMap(selection => {
    if (selection.kind === Kind.FIELD) {
      return selection.name.value.startsWith('__') ? [] : selection;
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

const withStringIds = (document: DocumentNode, schema: GraphQLSchema) =>
  schema.getType('ID') ? document : (
    visit(document, {
      NamedType: type =>
        type.name.value === 'ID' ?
          { ...type, name: { ...type.name, value: 'String' } }
        : undefined,
    })
  );

function measureWithVariables(
  document: DocumentNode,
  operation: OperationDefinitionNode,
  schema: GraphQLSchema,
  filteredSchema: GraphQLSchema,
  variables: Record<string, unknown>,
  wider: WiderSchema[]
): ReturnType<typeof measure> {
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
    document = withStringIds(
      parse(source, { maxTokens: MAX_TOKENS }),
      fullSchema
    );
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

  const cost = measureWithVariables(
    document,
    operation,
    fullSchema,
    filteredSchema,
    variables,
    wider
  );

  if (cost.width > MAX_ROOT_FIELDS) {
    throw new OperationRefused(
      `The ${kind} has ${cost.width} fields at the top level, at most ${MAX_ROOT_FIELDS} are allowed. Split it into several calls.`
    );
  }

  if (cost.depth > maxDepth) {
    throw new OperationRefused(
      `The query reaches depth ${cost.depth}, the limit is ${maxDepth}. Ask for fewer nested fields.`
    );
  }

  if (cost.complexity > maxComplexity) {
    throw new OperationRefused(tooComplex(kind, maxComplexity, cost));
  }

  const roots = rootFieldsOf(document, operation);

  return {
    document,
    operation,
    operationName: operation.name?.value,
    rootFields: roots.map(({ name }) => name.value),
    rootKeys: [
      ...new Set(roots.map(({ alias, name }) => (alias ?? name).value)),
    ],
  };
}
