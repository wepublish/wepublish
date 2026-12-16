export type RuleCombinator = 'AND' | 'OR' | 'NOT';

export const RULE_COMBINATORS: readonly RuleCombinator[] = ['AND', 'OR', 'NOT'];

export type RuleCondition = {
  kind: 'condition';
  key: string;
  field: string;
  operator: string;
  values: string[];
  labels?: Record<string, string>;
};

export type RuleGroup = {
  kind: 'group';
  key: string;
  combinator: RuleCombinator;
  children: RuleNode[];
};

export type RuleNode = RuleCondition | RuleGroup;

export type RuleWhere = Record<string, unknown>;

export type RuleFieldCodec = {
  field: string;
  operators: readonly string[];
  toWhere(operator: string, values: string[]): RuleWhere;
  fromWhere(value: unknown): { operator: string; values: string[] }[];
};

export type RuleFieldValues = Record<string, string[]>;

let lastKey = 0;

const nextKey = () => {
  lastKey += 1;

  return `rule-${lastKey}`;
};

export const newCondition = (
  field: string,
  operator: string,
  values: string[] = []
): RuleCondition => ({
  kind: 'condition',
  key: nextKey(),
  field,
  operator,
  values,
});

export const newGroup = (
  combinator: RuleCombinator = 'AND',
  children: RuleNode[] = []
): RuleGroup => ({
  kind: 'group',
  key: nextKey(),
  combinator,
  children,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isDefined = <T>(value: T | undefined): value is T => value !== undefined;

const toList = (value: unknown): RuleWhere[] => {
  if (value == null) {
    return [];
  }

  return (Array.isArray(value) ? value : [value]).filter(isRecord);
};

const unique = (values: string[]) => [...new Set(values)];

const idsOf = (filter: unknown, operator: 'in' | 'notIn'): string[] => {
  if (!isRecord(filter)) {
    return [];
  }

  const equals =
    operator === 'in' && typeof filter['equals'] === 'string' ?
      [filter['equals']]
    : [];
  const list = filter[operator];
  const listed =
    Array.isArray(list) ?
      list.filter((value): value is string => typeof value === 'string')
    : [];

  return unique([...equals, ...listed]);
};

export const relatedIdsCodec = (field: string): RuleFieldCodec => ({
  field,
  operators: ['some', 'none'],
  toWhere: (operator, values) => ({
    [field]: { [operator]: { id: { in: values } } },
  }),
  fromWhere: value =>
    ['some', 'none'].flatMap(operator => {
      const side = isRecord(value) ? value[operator] : undefined;
      const values = isRecord(side) ? idsOf(side['id'], 'in') : [];

      return values.length ? [{ operator, values }] : [];
    }),
});

export const idCodec = (field: string): RuleFieldCodec => ({
  field,
  operators: ['in', 'notIn'],
  toWhere: (operator, values) => ({ [field]: { [operator]: values } }),
  fromWhere: value =>
    (['in', 'notIn'] as const).flatMap(operator => {
      const values = idsOf(value, operator);

      return values.length ? [{ operator, values }] : [];
    }),
});

const partsOf = (node: RuleWhere, codecs: RuleFieldCodec[]): RuleNode[] => {
  const parts: RuleNode[] = [];

  codecs.forEach(codec => {
    if (node[codec.field] == null) {
      return;
    }

    codec
      .fromWhere(node[codec.field])
      .forEach(({ operator, values }) =>
        parts.push(newCondition(codec.field, operator, values))
      );
  });

  toList(node['AND']).forEach(child => parts.push(...partsOf(child, codecs)));

  (['OR', 'NOT'] as const).forEach(combinator => {
    const children = toList(node[combinator])
      .map(child => nodeOf(child, codecs))
      .filter(isDefined);

    if (children.length) {
      parts.push(newGroup(combinator, children));
    }
  });

  return parts;
};

const nodeOf = (
  node: RuleWhere,
  codecs: RuleFieldCodec[]
): RuleNode | undefined => {
  const parts = partsOf(node, codecs);

  if (!parts.length) {
    return undefined;
  }

  return parts.length === 1 ? parts[0] : newGroup('AND', parts);
};

export const whereToRules = (
  where: unknown,
  codecs: RuleFieldCodec[]
): RuleGroup => {
  const parts = isRecord(where) ? partsOf(where, codecs) : [];

  if (parts.length === 1 && parts[0].kind === 'group') {
    return parts[0];
  }

  return newGroup('AND', parts);
};

const nodeToWhere = (
  node: RuleNode,
  codecs: RuleFieldCodec[]
): RuleWhere | undefined => {
  if (node.kind === 'condition') {
    const codec = codecs.find(({ field }) => field === node.field);

    if (!codec || !node.values.length) {
      return undefined;
    }

    return codec.toWhere(node.operator, node.values);
  }

  const children = node.children
    .map(child => nodeToWhere(child, codecs))
    .filter(isDefined);

  if (!children.length) {
    return undefined;
  }

  if (node.combinator !== 'NOT' && children.length === 1) {
    return children[0];
  }

  return { [node.combinator]: children };
};

export const rulesToWhere = (
  group: RuleGroup,
  codecs: RuleFieldCodec[]
): RuleWhere | null => nodeToWhere(group, codecs) ?? null;

const conditionsOf = (node: RuleNode): RuleCondition[] =>
  node.kind === 'condition' ? [node] : node.children.flatMap(conditionsOf);

export const ruleValues = (group: RuleGroup): RuleFieldValues =>
  conditionsOf(group).reduce<RuleFieldValues>(
    (values, { field, values: ids }) => ({
      ...values,
      [field]: unique([...(values[field] ?? []), ...ids]),
    }),
    {}
  );

const pruned = (
  node: RuleNode,
  missing: RuleFieldValues
): RuleNode | undefined => {
  if (node.kind === 'condition') {
    const gone = missing[node.field] ?? [];
    const values = node.values.filter(value => !gone.includes(value));

    return values.length ? { ...node, values } : undefined;
  }

  const children = node.children
    .map(child => pruned(child, missing))
    .filter(isDefined);

  return children.length ? { ...node, children } : undefined;
};

export const withoutValues = (
  group: RuleGroup,
  missing: RuleFieldValues
): RuleGroup => {
  const kept = pruned(group, missing);

  return kept?.kind === 'group' ? kept : { ...group, children: [] };
};

const labelled = (
  node: RuleNode,
  labels: Record<string, Record<string, string>>
): RuleNode => {
  if (node.kind === 'group') {
    return {
      ...node,
      children: node.children.map(child => labelled(child, labels)),
    };
  }

  const known = labels[node.field] ?? {};
  const own = Object.fromEntries(
    node.values
      .filter(value => known[value] != null)
      .map(value => [value, known[value]])
  );

  return { ...node, labels: { ...node.labels, ...own } };
};

export const withLabels = (
  group: RuleGroup,
  labels: Record<string, Record<string, string>>
): RuleGroup => labelled(group, labels) as RuleGroup;
