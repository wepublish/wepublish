import {
  getNamedType,
  GraphQLArgument,
  GraphQLField,
  GraphQLNamedType,
  GraphQLObjectType,
  GraphQLSchema,
  isEnumType,
  isInputObjectType,
  isInterfaceType,
  isObjectType,
  isSpecifiedScalarType,
  isUnionType,
  printType,
} from 'graphql';
import { WiderSchema } from './operation-guard';
import { SearchWord, searchWords } from './search-words';

export type SchemaQuestion = {
  search?: string;
  fields?: string[];
  types?: string[];
};

type MayNot = (coordinate: string) => boolean;

const MAX_FOUND = 25;
const MAX_MORE = 60;
const MAX_RELATED_CHARS = 8_000;
const MAX_SEARCH_CHARS = 10_000;
const MAX_WITHHELD = 5;
const RESULT_DEPTH = 2;

const firstLine = (text: string | null | undefined) =>
  text?.trim().split('\n')[0]?.trim();

const printArgument = (arg: GraphQLArgument) =>
  `${arg.name}: ${arg.type}${
    arg.defaultValue === undefined || arg.defaultValue === null ?
      ''
    : ` = ${JSON.stringify(arg.defaultValue)}`
  }`;

const choicesIn = (
  { args }: GraphQLField<unknown, unknown>,
  words: SearchWord[]
) =>
  args.flatMap(({ type }) => {
    const named = getNamedType(type);

    if (!isEnumType(named) || /(sort|order)$/i.test(named.name)) {
      return [];
    }

    const values = named
      .getValues()
      .map(({ name }) => name)
      .filter(name =>
        words.some(({ word, terms }) =>
          [word, ...terms].some(term => name.toLowerCase().includes(term))
        )
      );

    return values.length ? [{ type: named.name, values }] : [];
  });

const signature = (
  field: GraphQLField<unknown, unknown>,
  words: SearchWord[],
  isForbidden: boolean,
  byArguments: string[] = []
) => {
  const args =
    field.args.length ? `(${field.args.map(printArgument).join(', ')})` : '';
  const description = firstLine(field.description);
  const choices = choicesIn(field, words)
    .map(({ type, values }) => ` ${type}: ${values.join(', ')}.`)
    .join('');

  const found =
    byArguments.length ? ` Argument: ${byArguments.join(', ')}.` : '';

  return `- ${field.name}${args}: ${field.type}${isForbidden ? " (NOT ALLOWED by the person's role, whatever the connection's level)" : ''}${description ? ` — ${description}` : ''}${choices}${found}`;
};

const rootsOf = (schema: GraphQLSchema) =>
  [
    { title: 'Query fields', type: schema.getQueryType() },
    { title: 'Mutation fields', type: schema.getMutationType() },
  ].flatMap(({ title, type }) =>
    type ? [{ title, type, fields: Object.values(type.getFields()) }] : []
  );

const names = (schema: GraphQLSchema) =>
  [
    ...rootsOf(schema).map(
      ({ title, fields }) =>
        `${title} (${fields.length}): ${fields
          .map(({ name }) => name)
          .sort()
          .join(', ')}`
    ),
    'Next: get_schema with `search` (a word, e.g. "invoice") or with `fields` (exact names from above).',
  ].join('\n\n');

const partsOf = (name: string) =>
  name
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(' ');

const isPartOf = (name: string, { word }: SearchWord) =>
  partsOf(name).some(part => part === word || part === `${word}s`);

const argumentsOf = (
  field: GraphQLField<unknown, unknown>,
  searched: SearchWord
) =>
  field.args.flatMap(({ name, type }) => {
    const named = getNamedType(type);

    return (
      isPartOf(name, searched) ? [name]
      : isInputObjectType(named) ?
        Object.keys(named.getFields())
          .filter(inner => isPartOf(inner, searched))
          .map(inner => `${name}.${inner}`)
      : []
    );
  });

const scoreOf = (
  field: GraphQLField<unknown, unknown>,
  searched: SearchWord
) => {
  const { name, description } = field;
  const { word, terms } = searched;
  const lower = name.toLowerCase();
  const text = firstLine(description)?.toLowerCase() ?? '';
  const parts = partsOf(name);
  const isPart = (term: string) =>
    parts.some(part => part === term || part === `${term}s`);
  const byArgument = argumentsOf(field, searched);

  return (
    isPart(word) ? 8
    : terms.some(isPart) ? 7
    : lower.includes(word) ? 6
    : terms.some(term => lower.includes(term)) ? 5
    : byArgument.some(found => !found.includes('.')) ? 3
    : byArgument.length ? 2
    : text.includes(word) ? 2
    : terms.some(term => text.includes(term)) ? 1
    : choicesIn(field, [searched]).length ? 1
    : 0
  );
};

const isWorthPrinting = (type: GraphQLNamedType) =>
  !isSpecifiedScalarType(type);

const inputsOf = (type: GraphQLNamedType) =>
  isInputObjectType(type) ?
    Object.values(type.getFields()).map(field => getNamedType(field.type))
  : [];

const outputsOf = (type: GraphQLNamedType) =>
  isObjectType(type) || isInterfaceType(type) ?
    Object.values(type.getFields()).map(field => getNamedType(field.type))
  : isUnionType(type) ? [...type.getTypes()]
  : [];

const closure = (
  start: GraphQLNamedType[],
  next: (type: GraphQLNamedType) => GraphQLNamedType[],
  depth: number
) => {
  const found = new Set<GraphQLNamedType>();
  let level = start;

  for (let i = 0; i < depth && level.length; i++) {
    level.forEach(type => found.add(type));
    level = level.flatMap(next).filter(type => !found.has(type));
  }

  return [...found];
};

const fieldNamesOf = (type: GraphQLNamedType | null | undefined) =>
  (
    type &&
    (isObjectType(type) || isInterfaceType(type) || isInputObjectType(type))
  ) ?
    Object.keys(type.getFields())
  : [];

const printWithLeftOut = (type: GraphQLNamedType, wider: WiderSchema[]) => {
  const named = new Set(fieldNamesOf(type));
  const notes: string[] = [];

  for (const { schema, because } of wider) {
    const missing = fieldNamesOf(schema().getType(type.name)).filter(
      name => !named.has(name)
    );

    missing.forEach(name => named.add(name));

    if (missing.length) {
      notes.push(`# Left out here: ${missing.join(', ')}. ${because}`);
    }
  }

  return [printType(type), ...notes].join('\n');
};

const describeField = (
  root: GraphQLObjectType,
  field: GraphQLField<unknown, unknown>,
  mayNot: MayNot,
  wider: WiderSchema[]
) => {
  const definition = printType(
    new GraphQLObjectType({
      name: root.name,
      fields: { [field.name]: root.toConfig().fields[field.name] },
    })
  );
  const related = [
    ...new Set([
      ...closure(
        field.args.map(arg => getNamedType(arg.type)),
        inputsOf,
        Infinity
      ),
      ...closure(
        [getNamedType(field.type)],
        type => outputsOf(type).filter(output => !isEnumType(output)),
        RESULT_DEPTH
      ),
    ]),
  ].filter(isWorthPrinting);

  const printed: string[] = [];
  const further: string[] = [];
  let size = 0;

  for (const type of related) {
    const text = printWithLeftOut(type, wider);

    if (size + text.length > MAX_RELATED_CHARS) {
      further.push(type.name);
    } else {
      size += text.length;
      printed.push(text);
    }
  }

  return [
    ...(mayNot(`${root.name}.${field.name}`) ?
      [
        `# The signed-in person may not use ${field.name}: their role does not allow it. Tell them, and do not try it.`,
      ]
    : []),
    definition,
    ...printed,
    ...(further.length ?
      [
        `Further types: ${further.join(', ')}. Call get_schema with \`types\` for those you need.`,
      ]
    : []),
  ].join('\n\n');
};

const matchesIn = (schema: GraphQLSchema, words: SearchWord[]) =>
  rootsOf(schema).flatMap(({ title, type, fields }) =>
    fields
      .map(field => {
        const scores: number[] = words.map(word => scoreOf(field, word));

        return {
          title,
          type,
          field,
          words: scores.filter(Boolean).length,
          score: scores.reduce((sum, score) => sum + score, 0),
          byArguments:
            scores.some(score => score >= 5) ?
              []
            : [...new Set(words.flatMap(word => argumentsOf(field, word)))],
        };
      })
      .filter(({ words }) => words > 0)
  );

type Match = ReturnType<typeof matchesIn>[number];

const mostWords = (matches: Match[]) =>
  Math.max(0, ...matches.map(({ words }) => words));

const best = (matches: Match[]) => {
  const most = mostWords(matches);

  return matches
    .filter(({ words }) => words === most)
    .sort(
      (a, b) => b.score - a.score || a.field.name.length - b.field.name.length
    );
};

const isList = ({ field }: Match) => /\[|^Paginated/.test(String(field.type));

const withheldFrom = (
  found: Match[],
  words: SearchWord[],
  wider: WiderSchema[]
) => {
  const most = mostWords(found);
  const highest = Math.max(0, ...found.map(({ score }) => score));

  for (const { schema, because } of wider) {
    const more = best(matchesIn(schema(), words)).filter(
      match =>
        match.words > most || (match.words === most && match.score > highest)
    );

    if (more.length) {
      return `Not available here: ${more
        .slice(0, MAX_WITHHELD)
        .map(({ field }) => field.name)
        .join(', ')}. ${because}`;
    }
  }

  return undefined;
};

const search = (
  schema: GraphQLSchema,
  text: string,
  wider: WiderSchema[],
  mayNot: MayNot
) => {
  const words = searchWords(text);
  const found = best(matchesIn(schema, words));
  const withheld = withheldFrom(found, words, wider);

  if (!found.length) {
    return [
      `Nothing found for "${text}". Try another word, or call get_schema without arguments for all names.`,
      withheld,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  const first =
    found.find(match => match.score === found[0].score && isList(match)) ??
    found[0];
  const detail = describeField(first.type, first.field, mayNot, wider);
  const groups = rootsOf(schema)
    .map(({ title, type }) => ({
      title,
      root: type.name,
      fields: found.filter(match => match.title === title),
    }))
    .filter(({ fields }) => fields.length);

  const list = groups
    .map(({ title, root, fields }) =>
      [
        `${title}:`,
        ...fields
          .slice(0, MAX_FOUND)
          .map(({ field, byArguments }) =>
            signature(
              field,
              words,
              mayNot(`${root}.${field.name}`),
              byArguments
            )
          ),
        ...(fields.length > MAX_FOUND ?
          [
            `… and ${fields.length - MAX_FOUND} more: ${fields
              .slice(MAX_FOUND, MAX_FOUND + MAX_MORE)
              .map(({ field }) => field.name)
              .join(', ')}${fields.length > MAX_FOUND + MAX_MORE ? ', …' : ''}`,
          ]
        : []),
      ].join('\n')
    )
    .join('\n\n');

  return [
    list,
    withheld,
    list.length + detail.length <= MAX_SEARCH_CHARS ?
      `In detail:\n\n${detail}`
    : undefined,
    'Next: get_schema with `fields` for arguments, filters and result types of the others.',
  ]
    .filter(Boolean)
    .join('\n\n');
};

const rootField = (schema: GraphQLSchema, name: string) =>
  rootsOf(schema)
    .flatMap(({ type, fields }) => fields.map(field => ({ type, field })))
    .find(({ field }) => field.name.toLowerCase() === name.toLowerCase());

const namedType = (schema: GraphQLSchema, name: string) =>
  Object.values(schema.getTypeMap()).find(
    type =>
      !type.name.startsWith('__') &&
      type.name.toLowerCase() === name.toLowerCase()
  );

export function describeSchema(
  schema: GraphQLSchema,
  { search: text, fields = [], types = [] }: SchemaQuestion = {},
  wider: WiderSchema[] = [],
  mayNot: MayNot = () => false,
  maxBytes = 30_000
): string {
  const reason = (name: string) =>
    wider.find(
      ({ schema }) => rootField(schema(), name) ?? namedType(schema(), name)
    )?.because;

  const answers = [
    ...(text?.trim() ?
      [{ name: 'search', text: search(schema, text.trim(), wider, mayNot) }]
    : []),
    ...fields.map(name => {
      const found = rootField(schema, name);
      const type = namedType(schema, name);

      return {
        name,
        text:
          found ? describeField(found.type, found.field, mayNot, wider)
          : type ?
            `# ${name} is a type, not a field of Query or Mutation. Call get_schema with types: ["${type.name}"].`
          : `# ${name}: ${reason(name) ?? 'no such field. Find it with `search`.'}`,
      };
    }),
    ...types.map(name => {
      const type = namedType(schema, name);
      const found = rootField(schema, name);

      return {
        name,
        text:
          type ? printWithLeftOut(type, wider)
          : found ?
            `# ${name} is a field, not a type. Call get_schema with fields: ["${found.field.name}"].`
          : `# ${name}: ${reason(name) ?? 'no such type. Find the field that returns it with `search`.'}`,
      };
    }),
  ];
  const written = (count: number) =>
    [
      ...answers.slice(0, count).map(({ text }) => text),
      ...(count < answers.length ?
        [
          `# Not described here, the answer would be too long: ${answers
            .slice(count)
            .map(({ name }) => name)
            .join(', ')}. Ask for them in another call.`,
        ]
      : []),
    ].join('\n\n');
  let count = answers.length;

  while (count > 1 && Buffer.byteLength(written(count)) > maxBytes) {
    count--;
  }

  return answers.length ? written(count) : names(schema);
}
