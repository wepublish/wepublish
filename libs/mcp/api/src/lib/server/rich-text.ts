import {
  getNullableType,
  GraphQLInputType,
  GraphQLSchema,
  isInputObjectType,
  isListType,
  isScalarType,
} from 'graphql';
import { mutationCalls } from './mutation-arguments';

const NODES = [
  'doc',
  'paragraph',
  'text',
  'heading',
  'blockquote',
  'codeBlock',
  'hardBreak',
  'horizontalRule',
  'bulletList',
  'orderedList',
  'listItem',
  'table',
  'tableRow',
  'tableHeader',
  'tableCell',
];

const MARKS = [
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  'superscript',
  'subscript',
  'highlight',
  'link',
  'textStyle',
];

type Found = { value: unknown; path: string };
type Problem = { path: string; text: string };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const richTexts = (
  value: unknown,
  type: GraphQLInputType,
  path: string
): Found[] => {
  const nullable = getNullableType(type);

  if (value == null) {
    return [];
  }

  if (isListType(nullable)) {
    return ([] as unknown[])
      .concat(value)
      .flatMap((item, index) =>
        richTexts(item, nullable.ofType, `${path}[${index}]`)
      );
  }

  if (isInputObjectType(nullable) && isObject(value)) {
    return Object.values(nullable.getFields()).flatMap(field =>
      richTexts(value[field.name], field.type, `${path}.${field.name}`)
    );
  }

  return isScalarType(nullable) && nullable.name === 'RichText' ?
      [{ value, path }]
    : [];
};

const asText = (type: string) =>
  `{"type":"text","text":"…","marks":[${type === 'link' ? '{"type":"link","attrs":{"href":"https://…"}}' : `{"type":"${type}"}`}]}`;

const markProblem = (marks: unknown, path: string): Problem | undefined => {
  if (!Array.isArray(marks)) {
    return { path, text: '"marks" must be a list of marks' };
  }

  const index = marks.findIndex(
    mark => !isObject(mark) || !MARKS.includes(mark['type'] as string)
  );
  const mark = marks[index];

  return index < 0 ? undefined : (
      {
        path: `${path}.marks[${index}]`,
        text: `«${isObject(mark) ? mark['type'] : mark}» is not a mark. Marks: ${MARKS.join(', ')}`,
      }
    );
};

const nodeProblem = (node: unknown, path: string): Problem | undefined => {
  if (!isObject(node)) {
    return { path, text: 'it is not a node object' };
  }

  const { type, text, marks, content } = node;

  if (typeof type !== 'string') {
    return { path, text: 'it has no "type"' };
  }

  if (MARKS.includes(type)) {
    return {
      path,
      text: `«${type}» is a mark, not a node; put it on a text node: ${asText(type)}`,
    };
  }

  if (!NODES.includes(type)) {
    return {
      path,
      text: `«${type}» is not a rich-text node. Nodes: ${NODES.join(', ')}`,
    };
  }

  if (marks) {
    const problem = markProblem(marks, path);

    if (problem) {
      return problem;
    }
  }

  if (type === 'text' && (typeof text !== 'string' || !text)) {
    return {
      path,
      text: 'a text node needs "text" with at least one character; leave an empty one out',
    };
  }

  if (type !== 'text' && content && !Array.isArray(content)) {
    return { path, text: '"content" must be a list of nodes' };
  }

  return undefined;
};

const documentProblem = ({ value, path }: Found): Problem | undefined => {
  if (!isObject(value) || value['type'] !== 'doc') {
    return {
      path,
      text: 'it must be a document: {"type":"doc","content":[…]}',
    };
  }

  const stack: Found[] = [{ value, path }];

  for (let next = stack.pop(); next; next = stack.pop()) {
    const problem = nodeProblem(next.value, next.path);

    if (problem) {
      return problem;
    }

    const { type, content } = next.value as Record<string, unknown>;

    if (type !== 'text' && Array.isArray(content)) {
      for (let index = content.length - 1; index >= 0; index--) {
        stack.push({
          value: content[index],
          path: `${next.path}.content[${index}]`,
        });
      }
    }
  }

  return undefined;
};

export function refuseBadRichText({
  schema,
  source,
  variables,
}: {
  schema: GraphQLSchema;
  source: string;
  variables: Record<string, unknown>;
}): string | undefined {
  const names = Object.keys(schema.getMutationType()?.getFields() ?? {});

  for (const call of mutationCalls(schema, source, variables, names)) {
    for (const { name, type } of call.definition.args) {
      for (const found of richTexts(call.args[name], type, name)) {
        const problem = documentProblem(found);

        if (problem) {
          return `Nothing was changed: the editor would open the whole text empty. ${call.name} ${problem.path}: ${problem.text}. Correct it and send the call again.`;
        }
      }
    }
  }

  return undefined;
}
