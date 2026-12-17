import { OperationRefused } from '../graphql/operation-guard';
import { ToolContext } from './content-tool';
import { ContentType, referenceOf } from './links';

const CANDIDATES = 10;

export const FIND_AUTHOR = /* GraphQL */ `
  query FindAuthor($filter: AuthorFilter) {
    authors(filter: $filter, sort: Name, order: Ascending, take: 100) {
      totalCount
      nodes {
        id
        name
      }
    }
  }
`;

export const FIND_TAG = /* GraphQL */ `
  query FindTag($filter: TagFilter) {
    tags(filter: $filter, sort: Tag, order: Ascending, take: 100) {
      totalCount
      nodes {
        id
        tag
      }
    }
  }
`;

const pick = (
  kind: 'author' | 'tag',
  text: string,
  id: string | undefined,
  nodes: { id: string; name: string }[]
) => {
  const same = nodes.filter(
    ({ name }) => name.trim().toLowerCase() === text.toLowerCase()
  );
  const [only, ...others] = same.length ? same : nodes;

  if (only && !others.length) {
    return only.id;
  }

  if (!only && id) {
    return id;
  }

  throw new OperationRefused(
    only ?
      `Several ${kind}s fit "${text}": ${[only, ...others]
        .slice(0, CANDIDATES)
        .map(({ id, name }) => `${name} (${kind}:${id})`)
        .join(
          ', '
        )}${others.length >= CANDIDATES ? ' and more' : ''}. Send the full name or the id in brackets.`
    : `There is no ${kind} called "${text}". Try only a part of the name, or look with search and type: ${kind}.`
  );
};

const wordsOf = (
  value: string,
  kind: 'author' | 'tag',
  context: ToolContext
) => {
  const text = value.trim();
  const { type, id, slug, name } = referenceOf(text, context) ?? {};
  const isLink = /^(https?:\/\/|\/)/i.test(text);

  return {
    id: !type || type === kind ? id : undefined,
    text:
      type === kind && isLink ? (name ?? slug?.replace(/-/g, ' ') ?? text)
      : type === kind ? (name ?? slug ?? id ?? text)
      : text,
  };
};

export async function findAuthor(value: string, context: ToolContext) {
  const { id, text } = wordsOf(value, 'author', context);
  const { data } = await context.ask<{
    authors: { nodes: { id: string; name: string }[] };
  }>(FIND_AUTHOR, { filter: { name: text } });

  return pick('author', text, id, data.authors.nodes);
}

const TAG_TYPES: Partial<Record<ContentType, string>> = {
  article: 'Article',
  page: 'Page',
  event: 'Event',
};

export async function findTag(
  value: string,
  of: ContentType,
  context: ToolContext
) {
  const { id, text } = wordsOf(value, 'tag', context);
  const { data } = await context.ask<{
    tags: { nodes: { id: string; tag?: string | null }[] };
  }>(FIND_TAG, { filter: { tag: text, type: TAG_TYPES[of] } });

  return pick(
    'tag',
    text,
    id,
    data.tags.nodes.map(({ id, tag }) => ({ id, name: tag ?? '' }))
  );
}
